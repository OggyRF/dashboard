"use client";
import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
function LinkHint(){
  const {pending}=useLinkStatus();
  return pending?<span className="nav-pending-hint" role="status" aria-label="Opening page"><span className="feedback-spinner" aria-hidden="true"/></span>:null;
}
export default function FeedbackLink({children,...props}:ComponentProps<typeof NextLink>){
  return <NextLink {...props}>{children}<LinkHint/></NextLink>;
}
