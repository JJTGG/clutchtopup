import {probeNexusSandbox} from "../../lib/fulfillment/providers/nexus-sandbox-probe.ts";
if(process.argv.length!==2 || process.env.CTU_NEXUS_SANDBOX_ACK!=="verified-sandbox-origin" || !process.env.CTU_NEXUS_SANDBOX_ORIGIN){
  console.error("A separately verified Nexus sandbox origin and explicit acknowledgement are required.");
  process.exit(2);
}
try {
  const result=await probeNexusSandbox(process.env.CTU_NEXUS_SANDBOX_ORIGIN);
  console.log("PASS provider sandbox status attestation; provider count:",result.providerCount);
  console.log("No supplier charge or order was attempted. This does not prove cost limits or delivery behavior.");
} catch {console.error("FAIL Nexus read-only status attestation.");process.exitCode=1;}
