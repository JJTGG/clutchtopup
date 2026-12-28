"use server";

import {checkoutReturn} from "@/lib/orders/checkout-contract";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function login(formData: FormData) {
  const supabase = await createClient();

  const next=checkoutReturn(formData.get("next"));
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    redirect("/auth/login?"+new URLSearchParams({error:"missing_fields",next}));
  }

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect("/auth/login?"+new URLSearchParams({error:"invalid_credentials",next}));
  }

  redirect(next);
}

export async function signup(formData: FormData) {
  const supabase = await createClient();

  const next=checkoutReturn(formData.get("next"));
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || password.length < 8) {
    redirect("/auth/signup?"+new URLSearchParams({error:"invalid_fields",next}));
  }

  const { error } = await supabase.auth.signUp({
    email,
    password,
  });

  if (error) {
    redirect("/auth/signup?"+new URLSearchParams({error:"signup_failed",next}));
  }

  redirect("/auth/login?"+new URLSearchParams({registered:"1",next}));
}

export async function logout() {
  const supabase = await createClient();

  // The SDK may clear local cookies even if remote revocation fails.
  let failed=false;
  try { const {error}=await supabase.auth.signOut(); failed=Boolean(error); }
  catch { failed=true; }
  if(failed)redirect("/auth/login?error=logout_failed");

  redirect("/auth/login");
}
