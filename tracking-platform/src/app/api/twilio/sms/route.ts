import { NextRequest, NextResponse } from "next/server";
import {
  isSupportAlertPhone,
  notifyOwnerOfWaitingThread,
  readThreadDoc,
  recordInbound,
  relayOwnerReply,
} from "@/lib/service-desk";
import { handleInboundWithAi } from "@/lib/support-ai";
import { readTwilioForm, twilioRequestTrusted, twiml } from "@/lib/twilio-rest";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const params = await readTwilioForm(request);
  if (!twilioRequestTrusted(request, params)) {
    return NextResponse.json({ error: "Invalid Twilio signature" }, { status: 403 });
  }
  if (isSupportAlertPhone(params.From || "")) {
    try {
      await relayOwnerReply(params.Body || "");
    } catch (err) {
      console.error("[twilio/sms] owner reply failed", err);
    }
    return twiml("");
  }
  const numMedia = Number(params.NumMedia || "0");
  const media = [];
  for (let i = 0; i < numMedia; i += 1) {
    const url = params[`MediaUrl${i}`];
    if (!url) continue;
    media.push({
      url,
      contentType: params[`MediaContentType${i}`] || "application/octet-stream",
    });
  }
  let inbound;
  try {
    inbound = await recordInbound({
      sid: params.MessageSid || "",
      fromRaw: params.From || "",
      channel: media.length > 0 ? "mms" : "sms",
      body: params.Body || "",
      media,
    });
  } catch (err) {
    console.error("[twilio/sms] store failed", err);
    return NextResponse.json({ error: "Could not store message" }, { status: 500 });
  }
  const thread = inbound.thread;
  try {
    await handleInboundWithAi(thread, params.Body || "", media.length);
  } catch (err) {
    console.error("[twilio/sms] ai reply failed", err);
  }
  if (inbound.fresh && thread) {
    try {
      const saved = await readThreadDoc(thread.phoneE164);
      if (saved?.needsReply === true && saved.optedOut !== true) {
        const preview = (params.Body || "").trim() || (media.length > 0 ? "Photo" : "Message");
        await notifyOwnerOfWaitingThread({ ...thread, needsReply: true, optedOut: false }, preview);
      }
    } catch (err) {
      console.error("[twilio/sms] owner alert failed", err);
    }
  }
  return twiml("");
}
