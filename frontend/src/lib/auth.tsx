import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { customerApi, type CustomerUser } from "@/lib/api/client";

interface AuthContextValue {
  user: CustomerUser | null;
  loading: boolean;
  error: string;
  login: (identity: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<CustomerUser>) => Promise<CustomerUser>;
  refresh: () => Promise<void>;
}
const Ctx = createContext<AuthContextValue>(null as unknown as AuthContextValue);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,setUser]=useState<CustomerUser|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const refresh=useCallback(async()=>{
    try { const result=await customerApi.me(); setUser(result.user); setError(""); }
    catch(cause) {
      setUser(null);
      if(cause instanceof Error && !("status" in cause && (cause as {status:number}).status===401)) setError(cause.message);
    } finally { setLoading(false); }
  },[]);
  useEffect(()=>{void refresh();},[refresh]);
  const login=useCallback(async(identity:string,password:string)=>{
    const result=await customerApi.login(identity,password); setUser(result.user); setError("");
  },[]);
  const register=useCallback(async(name:string,email:string,password:string)=>{
    const result=await customerApi.register(name,email,password); setUser(result.user); setError("");
  },[]);
  const logout=useCallback(async()=>{await customerApi.logout();setUser(null);},[]);
  const updateProfile=useCallback(async(data:Partial<CustomerUser>)=>{
    const result=await customerApi.updateProfile(data);setUser(result.user);return result.user;
  },[]);
  const value=useMemo(()=>({user,loading,error,login,register,logout,updateProfile,refresh}),[user,loading,error,login,register,logout,updateProfile,refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth=()=>useContext(Ctx);
