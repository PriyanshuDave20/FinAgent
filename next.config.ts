import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf.js uses dynamic imports / workers — must not be bundled
  serverExternalPackages: ["unpdf", "pdfjs-dist"],
};

export default nextConfig;
