import os from "node:os";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const port = req.nextUrl.port || process.env.PORT || "3000";
  const hostname = os.hostname();
  const nets = os.networkInterfaces();
  const lanAddresses: string[] = [];

  for (const addrs of Object.values(nets)) {
    for (const addr of addrs || []) {
      if (addr.family === "IPv4" && !addr.internal) {
        lanAddresses.push(addr.address);
      }
    }
  }

  const primaryIp = lanAddresses[0] || null;
  const bonjourHost = hostname.endsWith(".local") ? hostname : `${hostname}.local`;

  return NextResponse.json({
    port,
    primaryUrl: primaryIp ? `http://${primaryIp}:${port}` : null,
    bonjourUrl: `http://${bonjourHost}:${port}`,
    lanUrls: lanAddresses.map((ip) => `http://${ip}:${port}`),
  });
}
