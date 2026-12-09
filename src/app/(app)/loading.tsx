export default function Loading(){
  return <div className="route-loading space-y-5" role="status" aria-label="Loading page">
    <div className="flex items-center gap-2 text-sm text-muted"><span className="feedback-spinner text-brand" aria-hidden="true"/>Loading dashboard…</div>
    <div className="feedback-skeleton h-7 w-48 rounded-lg"/>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({length:4},(_,i)=><div key={i} className="card space-y-3 p-4"><div className="feedback-skeleton h-3 w-24 rounded"/><div className="feedback-skeleton h-7 w-16 rounded"/></div>)}</div>
    <div className="card space-y-4 p-4">{Array.from({length:6},(_,i)=><div key={i} className="flex items-center gap-4"><div className="feedback-skeleton h-9 w-9 shrink-0 rounded-full"/><div className="feedback-skeleton h-4 flex-1 rounded"/><div className="feedback-skeleton h-4 w-20 rounded"/><div className="feedback-skeleton h-4 w-16 rounded"/></div>)}</div>
  </div>;
}
