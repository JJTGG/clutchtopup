// Only test key; no actual payment, database, or supplier calls.
import {randomUUID} from "node:crypto";
import {createPaystackTestTransport} from "../../lib/payments/providers/paystack-http.ts";
const mode=process.argv[2];
if(process.argv.length!==3 || !["initialize","verify"].includes(mode) ||
    process.env.CTU_PAYSTACK_TEST_ACK!=="test-only"){
  console.error("Explicit test-only acknowledgement and initialize or verify mode required.");process.exit(2);
}
const client=createPaystackTestTransport(process.env.CTU_PAYSTACK_TEST_SECRET_KEY);
let stage="configuration";
try {
  client.requireConfig();
  let ref=process.env.CTU_PAYSTACK_TEST_REFERENCE;
  if(mode==="initialize"){
    stage="test checkout initialization";
    ref="CTPS-"+randomUUID();
    console.log("Synthetic reference:",ref,"(retain for read-only recovery)");
    await client.initialize(ref,"100.00","clutchtopup-test@example.invalid");
    console.log("PASS unpaid test checkout created; no payment attempt submitted");
  }
  stage="test transaction verification";
  const observation=await client.verify(ref,"100.00");
  if(mode==="initialize" && !["abandoned","ongoing","pending"].includes(observation.status)) throw Error("Unexpected success without payment.");
  console.log("PASS test-domain reference and exact amount verified:",observation.status,observation.amount,"NGN");
  console.log("The amount is the transaction amount, not evidence of receipt or settlement.");
} catch {
  console.error("FAIL at "+stage+"; use test dashboard or verify existing reference before creating another checkout.");
  process.exitCode=1;
}
