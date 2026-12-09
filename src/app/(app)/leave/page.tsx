import { redirect } from "next/navigation";

// Keep bookmarks and previously issued notification links working.
export default async function LegacyLeavePage({searchParams}:PageProps<"/leave">){
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries(await searchParams)){
    if(Array.isArray(value)){for(const item of value)params.append(key,item);}
    else if(typeof value==="string")params.append(key,value);
  }
  const query=params.toString();
  redirect("/attendance/leave"+(query?"?"+query:""));
}
