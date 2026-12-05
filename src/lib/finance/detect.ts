/**
 * Finance detection engine — subscriptions, duplicate charges, unusual spend.
 *
 * Deterministic rule engine (no LLM): every finding derives from the imported
 * transaction rows themselves, so the same input always yields the same
 * report. Amounts are SIGNED (positive = money in, negative = money out —
 * see models/finance.ts); all three detectors only look at rows with
 * is_transfer=false and amount < 0 (real charges), so transfers between the
 * user's own accounts and income are never flagged.
 */
import { diffDays } from "@/lib/dates";
import type {
  DetectionReport,
  DuplicateFinding,
  FinanceTransaction,
  SubscriptionFinding,
  UnusualFinding,
} from "@/lib/models/finance";

/** Tunables for detectPatterns (wired from the finance job config). */
export interface DetectOptions {
  /** Max calendar days between two charges to call them a double-charge. */
  duplicateWindowDays: number;
  /** Minimum occurrences before a merchant group counts as a subscription. */
  subscriptionMinOccurrences: number;
  /** Multiple of the merchant's typical charge above which a charge is unusual. */
  unusualRatio: number;
}

// ---------------------------------------------------------------------------
// Merchant normalization
// ---------------------------------------------------------------------------

/** Trailing 2-letter state codes that ride along on card descriptors
 * ("NETFLIX.COM 866-579-7172 CA") and carry no merchant identity. */
const STATE_CODES = new Set([
  "al", "ak", "az", "ar", "ca", "co", "ct", "de", "fl", "ga", "hi", "id",
  "il", "in", "ia", "ks", "ky", "la", "me", "md", "ma", "mi", "mn", "ms",
  "mo", "mt", "ne", "nv", "nh", "nj", "nm", "ny", "nc", "nd", "oh", "ok",
  "or", "pa", "ri", "sc", "sd", "tn", "tx", "ut", "vt", "va", "wa", "wv",
  "wi", "wy", "dc",
]);

const REF_NUMBER = /#\S+/g; // "#1234", "#123"
const DATE_FRAGMENT = /\b\d{1,2}[/-]\d{1,2}\b/g; // "01/15", "1-15"
const LONG_DIGIT_RUN = /\d{6,}/g; // reference ids "459002837"
const NON_MERCHANT_CHARS = /[^a-z0-9.]+/g;

/**
 * Reduce a raw statement description to a stable merchant key:
 * lowercase, strip reference numbers / date fragments / long digit runs,
 * drop tokens without letters (phone pieces, store numbers), strip trailing
 * state codes, collapse whitespace, keep at most the first 3 significant
 * tokens. e.g. "NETFLIX.COM 866-579-7172 CA" -> "netflix.com";
 * "SQ *COFFEE SHOP #123" -> "sq coffee shop".
 */
export function normalizeMerchant(description: string): string {
  let s = description.toLowerCase();
  s = s.replace(REF_NUMBER, " ");
  s = s.replace(DATE_FRAGMENT, " ");
  s = s.replace(LONG_DIGIT_RUN, " ");
  s = s.replace(NON_MERCHANT_CHARS, " ");

  // Tokens with no letters are noise: leftover digit fragments from phone
  // numbers, bare store numbers, years.
  const tokens = s.split(/\s+/).filter((t) => /[a-z]/.test(t));

  // Descriptors commonly end with the billing state after the phone number.
  while (tokens.length > 1 && STATE_CODES.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }

  return tokens.slice(0, 3).join(" ");
}

// ---------------------------------------------------------------------------
// Small deterministic helpers
// ---------------------------------------------------------------------------

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Median of a numeric slice (mean of the two middles for even counts). */
function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Population standard deviation. */
function stdev(nums: number[]): number {
  if (nums.length === 0) return 0;
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const variance =
    nums.reduce((acc, n) => acc + (n - mean) * (n - mean), 0) / nums.length;
  return Math.sqrt(variance);
}

function longestCommonPrefix(strs: string[]): string {
  if (strs.length === 0) return "";
  let prefix = strs[0];
  for (const s of strs) {
    let i = 0;
    while (i < prefix.length && i < s.length && prefix[i] === s[i]) i++;
    prefix = prefix.slice(0, i);
    if (!prefix) break;
  }
  return prefix;
}

/** Display name for a merchant group: the longest common prefix of the raw
 * descriptions, normalized ("most common raw description prefix"), falling
 * back to the group key. */
function commonMerchant(
  members: FinanceTransaction[],
  key: string,
): string {
  const lowered = members.map((m) => m.description.toLowerCase());
  return normalizeMerchant(longestCommonPrefix(lowered)) || key;
}

// ---------------------------------------------------------------------------
// detectPatterns
// ---------------------------------------------------------------------------

export function detectPatterns(
  txns: FinanceTransaction[],
  opts: DetectOptions,
): DetectionReport {
  // Only real charges: no own-account transfers, no income (signed amounts).
  const charges = txns.filter((t) => !t.is_transfer && t.amount < 0);
  const groups = groupByMerchant(charges);

  const subscriptions = detectSubscriptions(groups, opts);
  const duplicates = detectDuplicates(groups, opts);
  const unusual = detectUnusual(charges, groups, opts);

  // Wasted-money estimate: weekly cadences bill ~4.33x per month.
  const monthly_subscription_total = round2(
    subscriptions.reduce(
      (sum, s) =>
        sum +
        (s.cadence_days <= 10 ? s.monthly_amount * 4.33 : s.monthly_amount),
      0,
    ),
  );

  return { subscriptions, duplicates, unusual, monthly_subscription_total };
}

/** Non-transfer charges grouped by normalized merchant (insertion order =
 * first-seen merchant order, so downstream output is deterministic). */
function groupByMerchant(
  charges: FinanceTransaction[],
): Map<string, FinanceTransaction[]> {
  const groups = new Map<string, FinanceTransaction[]>();
  for (const t of charges) {
    const key = normalizeMerchant(t.description);
    if (!key) continue;
    const bucket = groups.get(key);
    if (bucket) bucket.push(t);
    else groups.set(key, [t]);
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

function detectSubscriptions(
  groups: Map<string, FinanceTransaction[]>,
  opts: DetectOptions,
): SubscriptionFinding[] {
  const findings: SubscriptionFinding[] = [];

  for (const [key, members] of groups) {
    if (members.length < opts.subscriptionMinOccurrences) continue;

    // Date order (Array.sort is stable, so same-day ties keep input order).
    const sorted = [...members].sort((a, b) => a.date.localeCompare(b.date));
    const amounts = sorted.map((t) => Math.abs(t.amount));
    const med = median(amounts);
    if (med <= 0) continue;
    // Every charge within 5% of the group's median charge.
    if (!amounts.every((a) => Math.abs(a - med) <= 0.05 * med)) continue;

    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      gaps.push(diffDays(sorted[i].date, sorted[i - 1].date));
    }
    if (gaps.some((g) => !Number.isFinite(g))) continue;
    const medGap = median(gaps);
    // Weekly-to-monthly cadence only.
    if (medGap < 6 || medGap > 45) continue;

    const allEqual = amounts.every((a) => a === amounts[0]);
    const gapStd = stdev(gaps);
    const confidence = Math.min(
      1,
      0.6 + (allEqual ? 0.2 : 0) + (gapStd <= 3 ? 0.2 : 0),
    );

    findings.push({
      id: `sub-${key}`,
      merchant: commonMerchant(sorted, key),
      monthly_amount: round2(med),
      occurrences: sorted.length,
      first_date: sorted[0].date,
      last_date: sorted[sorted.length - 1].date,
      cadence_days: round2(medGap),
      confidence,
      txn_ids: sorted.map((t) => t.id),
      total_spent: round2(amounts.reduce((a, b) => a + b, 0)),
    });
  }

  return findings.sort(
    (a, b) =>
      b.total_spent - a.total_spent || a.merchant.localeCompare(b.merchant),
  );
}

// ---------------------------------------------------------------------------
// Duplicates
// ---------------------------------------------------------------------------

/** 0.95 same day, 0.85 one day apart, 0.7 otherwise. */
function duplicateConfidence(daysApart: number): number {
  if (daysApart === 0) return 0.95;
  if (daysApart === 1) return 0.85;
  return 0.7;
}

function duplicateReason(
  count: number,
  amount: number,
  merchant: string,
  daysApart: number,
): string {
  const who = count === 2 ? "Two charges" : `${count} charges`;
  const dayWord = daysApart === 1 ? "day" : "days";
  return `${who} of $${amount.toFixed(2)} at ${merchant} within ${daysApart} ${dayWord}`;
}

function detectDuplicates(
  groups: Map<string, FinanceTransaction[]>,
  opts: DetectOptions,
): DuplicateFinding[] {
  const findings: DuplicateFinding[] = [];
  let seq = 0;

  for (const [key, members] of groups) {
    if (members.length < 2) continue;

    const n = members.length;
    // Connected components over suspect pairs: if A~B and B~C, one finding
    // covers [A,B,C]. Track each edge's confidence; a component takes its
    // weakest edge.
    const adj: number[][] = Array.from({ length: n }, () => []);
    const edgeConf = new Map<string, number>();

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(members[i].amount - members[j].amount) > 0.01) continue;
        const days = Math.abs(diffDays(members[i].date, members[j].date));
        if (!Number.isFinite(days) || days > opts.duplicateWindowDays) continue;
        adj[i].push(j);
        adj[j].push(i);
        edgeConf.set(`${i}:${j}`, duplicateConfidence(days));
      }
    }

    const seen = new Array<boolean>(n).fill(false);
    for (let start = 0; start < n; start++) {
      if (seen[start] || adj[start].length === 0) continue;

      const comp: number[] = [];
      const stack = [start];
      seen[start] = true;
      while (stack.length) {
        const cur = stack.pop() as number;
        comp.push(cur);
        for (const nb of adj[cur]) {
          if (!seen[nb]) {
            seen[nb] = true;
            stack.push(nb);
          }
        }
      }

      // Date order so txn_ids read chronologically.
      comp.sort(
        (a, b) => members[a].date.localeCompare(members[b].date) || a - b,
      );

      const first = members[comp[0]];
      const last = members[comp[comp.length - 1]];
      const span = Math.abs(diffDays(last.date, first.date));

      let conf = 1;
      for (let x = 0; x < comp.length; x++) {
        for (let y = x + 1; y < comp.length; y++) {
          const c = edgeConf.get(`${comp[x]}:${comp[y]}`);
          if (c !== undefined && c < conf) conf = c;
        }
      }

      const amount = round2(
        Math.max(...comp.map((i) => Math.abs(members[i].amount))),
      );

      seq += 1;
      findings.push({
        id: `dup-${seq}`,
        txn_ids: comp.map((i) => members[i].id),
        merchant: key,
        amount,
        days_apart: span,
        confidence: conf,
        reason: duplicateReason(comp.length, amount, key, span),
      });
    }
  }

  return findings.sort(
    (a, b) =>
      b.amount - a.amount ||
      a.merchant.localeCompare(b.merchant) ||
      a.days_apart - b.days_apart,
  );
}

// ---------------------------------------------------------------------------
// Unusual spending
// ---------------------------------------------------------------------------

function detectUnusual(
  charges: FinanceTransaction[],
  groups: Map<string, FinanceTransaction[]>,
  opts: DetectOptions,
): UnusualFinding[] {
  const findings: UnusualFinding[] = [];
  const flagged = new Set<string>();

  // Overall typical charge: median across all non-transfer charges, used for
  // merchants with too little history to have a median of their own.
  const overallMedian = median(charges.map((t) => Math.abs(t.amount)));

  for (const [key, members] of groups) {
    for (const t of members) {
      if (flagged.has(t.id)) continue;
      const mag = Math.abs(t.amount);
      const others = members.filter((m) => m.id !== t.id);

      if (others.length >= 3) {
        // Merchant-history rule: candidate vs the median of the other
        // charges at this merchant.
        const typical = median(others.map((o) => Math.abs(o.amount)));
        if (typical <= 0) continue;
        const ratio = mag / typical;
        if (mag > opts.unusualRatio * typical && mag >= 50) {
          flagged.add(t.id);
          findings.push({
            id: `unusual-${t.id}`,
            txn_id: t.id,
            merchant: key,
            amount: round2(mag),
            typical_amount: round2(typical),
            ratio: round2(ratio),
            reason: `${ratio.toFixed(1)}\u00d7 the usual $${typical.toFixed(2)} at this merchant`,
          });
        }
      } else {
        // Thin history / first-time merchant: fall back to the overall
        // spending pattern.
        if (
          mag > 1000 &&
          overallMedian > 0 &&
          mag > 3 * overallMedian
        ) {
          flagged.add(t.id);
          findings.push({
            id: `unusual-${t.id}`,
            txn_id: t.id,
            merchant: key,
            amount: round2(mag),
            typical_amount: round2(overallMedian),
            ratio: round2(mag / overallMedian),
            reason: `large first-time charge vs your $${round2(overallMedian).toFixed(2)} typical`,
          });
        }
      }
    }
  }

  return findings.sort(
    (a, b) =>
      b.amount - a.amount ||
      a.merchant.localeCompare(b.merchant) ||
      a.txn_id.localeCompare(b.txn_id),
  );
}
