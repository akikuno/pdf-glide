import {createContext,useContext,useMemo} from "react";
import {useRpc as useHostRpc,type PluginClientContext} from "@getpaseo/plugin/client";

/** Set where another plugin shows the reader: Paseo's own hook would call that plugin there. */
export const OwnRpc=createContext<PluginClientContext["rpc"]|null>(null);

export const useRpc:typeof useHostRpc=contract=>{
  const host=useHostRpc(contract);
  const own=useContext(OwnRpc);
  return useMemo(()=>own?input=>own(contract,input):host,[own,host,contract]);
};
