import {createContext,useContext,useEffect} from "react";

// Paseo wraps the server message with transport metadata.
export function pdfChanged(error:unknown){
  const message=error && typeof error==="object" && "message" in error?error.message:error;
  return typeof message==="string" && message.includes("PDF changed; reload it.");
}

export const Recovery=createContext({reload:()=>{},changed:()=>{}});
export function useRecovery(error?:unknown){
  const recovery=useContext(Recovery);
  useEffect(()=>{
    if(pdfChanged(error))recovery.changed();
  },[error,recovery]);
  return recovery;
}
