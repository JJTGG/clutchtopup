// Standalone sandbox-only probe. No Supabase client, supplier, production host or real payment.
import { randomUUID } from "node:crypto";
import { createMonnifyTransport } from "../../lib/payments/providers/monnify-http.ts";

const mode=process.argv[2];
if (!["auth","initialize","verify"].includes(mode) || process.argv.length!==3 ||
    process.env.CTU_MONNIFY_SANDBOX_ACK !== "sandbox-only") {
  console.error("Explicit sandbox-only acknowledgement and one mode (auth, initialize, verify) required.");
  process.exit(2);
}
const config={
  baseUrl:"https://sandbox.monnify.com",
  apiKey:process.env.CTU_MONNIFY_SANDBOX_API_KEY,
  secretKey:process.env.CTU_MONNIFY_SANDBOX_SECRET_KEY,
  contractCode:process.env.CTU_MONNIFY_SANDBOX_CONTRACT_CODE,
  appUrl:"https://example.invalid",
};
const transport=createMonnifyTransport(config);
let stage="configuration";
try {
  if (transport.requireConfig()!=="sandbox") throw Error("Wrong environment.");
  if (mode==="auth") {
    stage="sandbox authentication";
    await transport.authenticate();
    console.log("PASS sandbox authentication; no transaction created");
  } else {
    let merchant=process.env.CTU_MONNIFY_SANDBOX_MERCHANT_REFERENCE;
    let reference=process.env.CTU_MONNIFY_SANDBOX_TRANSACTION_REFERENCE;
    if (mode==="initialize") {
      // Unique synthetic ID, fixed small test amount, no real customer or card.
      const id=randomUUID();
      merchant="CTP-"+id;
      stage="sandbox initialization";
      console.log("Synthetic merchant reference:",merchant,"(retain for read-only recovery; never retry initialization)");
      const result=await transport.provider.initialize({
        orderId:id,orderNumber:"CT-"+id.replaceAll("-","").slice(0,12).toUpperCase(),
        amount:"100.00",currency:"NGN",merchantReference:merchant,
        customerEmail:"clutchtopup-sandbox@example.invalid",
      });
      reference=result.providerReference;
      console.log("Synthetic transaction reference:",reference);
      console.log("PASS sandbox checkout initialization; no payment submitted");
    }
    stage="read-only verification";
    if (!merchant || !/^CTP-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(merchant))
      throw Error("Invalid synthetic merchant reference.");
    // Merchant-only lookup is the recovery path for a lost initialization response.
    const byMerchant=await transport.verifyByMerchant(merchant);
    if (byMerchant.merchantReference!==merchant || byMerchant.currency!=="NGN" ||
        (reference && byMerchant.providerReference!==reference)) throw Error("Merchant lookup mismatch.");
    const byTransaction=await transport.provider.verify(byMerchant.providerReference);
    if (byTransaction.providerReference!==byMerchant.providerReference ||
        byTransaction.merchantReference!==merchant || byTransaction.currency!=="NGN" ||
        byTransaction.providerStatus!==byMerchant.providerStatus || byTransaction.amount!==byMerchant.amount)
      throw Error("Lookup disagreement.");
    if (mode==="initialize" && (byTransaction.providerStatus!=="PENDING" || byTransaction.amount!=="0.00"))
      throw Error("Unexpected unpaid checkout status.");
    console.log("PASS matching independent query identities:",byTransaction.providerStatus,byTransaction.amount,"NGN");
    console.log("No database credit, supplier dispatch, or payment attempt was performed.");
  }
} catch {
  // Never print raw provider messages, response bodies, tokens, credentials or stack traces.
  console.error("FAIL at "+stage+"; inspect sandbox dashboard or verify by merchant reference before attempting another initialization.");
  process.exitCode=1;
}
