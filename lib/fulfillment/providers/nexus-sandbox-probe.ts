// Only a status attestation; no credentials, catalog writes or supplier submission.
export async function probeNexusSandbox(origin: string, requestFetch: typeof fetch = fetch) {
  const url=new URL(origin);
  if (url.protocol!=="https:" || url.username || url.password || url.port || url.search || url.hash ||
      url.pathname!=="/" || origin!==url.origin || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(url.hostname))
    throw new Error("An explicitly verified HTTPS Nexus sandbox origin is required.");
  const response=await requestFetch(url.origin+"/api/v1/sandbox",{
    method:"GET",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000),
  });
  if(!response.ok) throw new Error("Nexus sandbox status unavailable.");
  const row=await response.json();
  if(!row || typeof row!=="object" || row.mode!=="sandbox" || row.realMoney!==false ||
      !Array.isArray(row.providers) || !row.providers.every((p:unknown)=>typeof p==="string" && p.length>0 && p.length<=128))
    throw new Error("Nexus did not attest to a non-real-money sandbox.");
  return {mode:row.mode,realMoney:row.realMoney,providerCount:row.providers.length};
}
