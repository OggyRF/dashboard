"use client";
import { createContext, useActionState, useCallback, useContext, useRef, useState, type ReactNode, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/server/actions/helpers";
type Toast={id:number;message:string;error:boolean};
const Context=createContext<(message:string,error?:boolean)=>void>(()=>{});
export function FeedbackProvider({children}:{children:ReactNode}){
  const [toasts,setToasts]=useState<Toast[]>([]);
  const seq=useRef(0);
  const dismiss=useCallback((id:number)=>setToasts(t=>t.filter(x=>x.id!==id)),[]);
  const notify=useCallback((message:string,error=false)=>{
    const id=++seq.current;
    setToasts(t=>[...t.slice(-3),{id,message,error}]);
    if(!error)window.setTimeout(()=>dismiss(id),4500);
  },[dismiss]);
  return <Context.Provider value={notify}>{children}<div className="feedback-toasts print:hidden">{toasts.map(t=><div key={t.id} role={t.error?"alert":"status"} className={"feedback-toast "+(t.error?"feedback-toast-error":"feedback-toast-ok")}><span aria-hidden="true" className="feedback-toast-icon">{t.error?"!":"✓"}</span><span className="flex-1 text-sm">{t.message}</span><button type="button" onClick={()=>dismiss(t.id)} aria-label="Dismiss notification" className="feedback-toast-close">×</button></div>)}</div></Context.Provider>;
}
export function useFeedback(){return useContext(Context);}
export function useFeedbackActionState(action:(state:ActionResult,payload:FormData)=>ActionResult|Promise<ActionResult>,initial:ActionResult){
  const notify=useFeedback();
  return useActionState<ActionResult,FormData>(async(state,payload)=>{
    const result=await action(state,payload);
    if(result&&typeof result==="object"){
      if("error" in result&&typeof result.error==="string"&&result.error)notify(result.error,true);
      else if("ok" in result&&typeof result.ok==="string"&&result.ok)notify(result.ok);
    }
    return result;
  },initial);
}
export function FeedbackButton({children,disabled,busy=false,type="submit",...props}:ComponentProps<"button">&{busy?:boolean}){
  const status=useFormStatus();
  const loading=busy||(type==="submit"&&status.pending);
  return <button {...props} type={type} disabled={disabled||loading} aria-busy={loading||undefined}>{loading&&<span className="feedback-spinner" aria-hidden="true"/>}{children}{loading&&<span className="sr-only">Processing</span>}</button>;
}
