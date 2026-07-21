import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function response(message, status) {
  return NextResponse.json({ message }, { status });
}

export async function POST(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const authorization = request.headers.get("authorization") || "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!url || !anonKey || !serviceRoleKey) {
    return response("Email invitations need a Supabase URL, anon key, and service role key.", 503);
  }
  if (!accessToken) return response("Please sign in again before sending an invitation.", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return response("The invitation details could not be read.", 400);
  }

  const businessId = String(body?.businessId || "").trim();
  const email = String(body?.email || "").trim().toLowerCase();
  if (!businessId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response("Enter a valid salesperson email address.", 400);
  }

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(accessToken);
  if (userError || !userData.user) return response("Please sign in again before sending an invitation.", 401);

  const admin = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: membership, error: membershipError } = await admin
    .from("business_members")
    .select("role")
    .eq("business_id", businessId)
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (membershipError) return response("We could not verify your permission to manage this team.", 500);
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return response("Only an owner or admin can invite salespeople.", 403);
  }

  const { data: existingInvite, error: inviteLookupError } = await admin
    .from("sales_team_invitations")
    .select("id, status, invite_token")
    .eq("business_id", businessId)
    .eq("email", email)
    .maybeSingle();

  if (inviteLookupError) return response("The invitation could not be prepared.", 500);
  if (existingInvite?.status === "accepted") return response("This email already belongs to a salesperson in this business.", 409);

  const inviteToken = randomUUID();
  const invitation = {
    business_id: businessId,
    email,
    role: "salesperson",
    status: "pending",
    invite_token: inviteToken,
    invited_by: userData.user.id,
    accepted_by: null,
    accepted_at: null,
    revoked_at: null,
  };
  const write = existingInvite
    ? admin.from("sales_team_invitations").update(invitation).eq("id", existingInvite.id)
    : admin.from("sales_team_invitations").insert(invitation);
  const { error: writeError } = await write;
  if (writeError) return response("The invitation could not be saved.", 500);

  const { error: deliveryError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { sales_invite_token: inviteToken },
    redirectTo: new URL(request.url).origin,
  });

  if (deliveryError) {
    if (existingInvite) {
      await admin.from("sales_team_invitations").update({
        invite_token: existingInvite.invite_token,
        status: existingInvite.status,
      }).eq("id", existingInvite.id);
    } else {
      await admin.from("sales_team_invitations").delete().eq("business_id", businessId).eq("email", email);
    }
    return response(deliveryError.message || "The email invitation could not be sent.", 400);
  }

  return NextResponse.json({ ok: true, message: `Invitation sent to ${email}.` });
}
