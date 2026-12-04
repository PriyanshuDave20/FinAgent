from langgraph.graph import END, StateGraph
from app.agent.nodes import (
    initialize_node,
    extract_bank_transactions_node,
    extract_erp_entries_node,
    match_transactions_node,
    validate_matches_node,
    revise_rules_node,
    detect_exceptions_node,
    generate_report_node,
    recommend_actions_node,
    update_memory_node,
)
from app.agent.state import AgentState
from app.memory.interface import MemoryInterface
from app.rag.document_processor import BankStatementProcessor


def build_graph(
    memory: MemoryInterface,
    processor: BankStatementProcessor,
    statement_files: list[str],
    erp_config: dict,
    period_start,
    period_end,
):
    """Compile the reconciliation workflow graph."""

    def bind_init(state: AgentState) -> AgentState:
        return initialize_node(state, memory, state.get("job_id", ""), state.get("goal", ""))

    def bind_extract_bank(state: AgentState) -> AgentState:
        return extract_bank_transactions_node(state, statement_files, processor)

    def bind_extract_erp(state: AgentState) -> AgentState:
        return extract_erp_entries_node(state, erp_config, period_start, period_end)

    def bind_match(state: AgentState) -> AgentState:
        return match_transactions_node(state, state.get("match_rules"))

    def bind_validate(state: AgentState) -> AgentState:
        return validate_matches_node(state)

    def bind_revise(state: AgentState) -> AgentState:
        return revise_rules_node(state)

    def bind_exceptions(state: AgentState) -> AgentState:
        return detect_exceptions_node(state)

    def bind_report(state: AgentState) -> AgentState:
        return generate_report_node(state)

    def bind_recommend(state: AgentState) -> AgentState:
        return recommend_actions_node(state)

    def bind_memory(state: AgentState) -> AgentState:
        return update_memory_node(state, memory)

    graph = StateGraph(AgentState)

    graph.add_node("initialize", bind_init)
    graph.add_node("extract_bank", bind_extract_bank)
    graph.add_node("extract_erp", bind_extract_erp)
    graph.add_node("match", bind_match)
    graph.add_node("validate", bind_validate)
    graph.add_node("revise", bind_revise)
    graph.add_node("exceptions", bind_exceptions)
    graph.add_node("report", bind_report)
    graph.add_node("recommend", bind_recommend)
    graph.add_node("update_memory", bind_memory)

    graph.add_edge("initialize", "extract_bank")
    graph.add_edge("extract_bank", "extract_erp")
    graph.add_edge("extract_erp", "match")
    graph.add_edge("match", "validate")

    def should_revise(state: AgentState) -> str:
        next_action = state.get("next_action", "complete")
        if next_action == "revise":
            return "revise"
        return "exceptions"

    graph.add_conditional_edges(
        "validate",
        should_revise,
        {"revise": "revise", "exceptions": "exceptions"},
    )

    graph.add_edge("revise", "match")
    graph.add_edge("exceptions", "report")
    graph.add_edge("report", "recommend")
    graph.add_edge("recommend", "update_memory")
    graph.add_edge("update_memory", END)

    graph.set_entry_point("initialize")
    return graph.compile()
