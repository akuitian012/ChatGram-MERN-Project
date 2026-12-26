import {useEffect,useRef,useState} from "react";
import {io} from "socket.io-client";
import axios from "axios";
import React from "react";
const BASE=import.meta.env.VITE_API_URL||"http://localhost:5000";
const api=axios.create({baseURL:BASE+"/api"});
api.interceptors.request.use(c=>{const t=localStorage.getItem("cg_token");if(t)c.headers.Authorization="Bearer "+t;return c});
const photo=u=>u?.avatar?BASE+u.avatar:"";
function Avatar({u}){return <div className="avatar">{photo(u)?<img src={photo(u)}/>:((u?.name||"?")[0].toUpperCase())}</div>}
function Auth({done}) {
 const [mode,setMode]=useState("login"),[v,setV]=useState({name:"",username:"",email:"",password:""}),[err,setErr]=useState("");
 const change=e=>setV({...v,[e.target.name]:e.target.value});
 async function submit(e){e.preventDefault();setErr("");try{const {data}=await api.post("/auth/"+mode,v);localStorage.setItem("cg_token",data.token);done(data.user)}catch(x){setErr(x.response?.data?.message||"Request failed")}}
 return <div className="auth"><form className="authbox" onSubmit={submit}><h1>◎ ChatGram</h1><p>Connect with people who matter.</p>{mode==="signup"&&<><input name="name" placeholder="Full name" value={v.name} onChange={change} required/><input name="username" placeholder="Username" value={v.username} onChange={change} required/></>}<input name="email" type="email" placeholder="Email" value={v.email} onChange={change} required/><input name="password" type="password" placeholder="Password (min 8 characters)" value={v.password} onChange={change} minLength="8" required/>{err&&<small className="error">{err}</small>}<button className="primary">{mode==="login"?"Log in":"Create account"}</button><small>{mode==="login"?"New here?":"Already registered?"} <a onClick={()=>setMode(mode==="login"?"signup":"login")}>{mode==="login"?"Sign up":"Log in"}</a></small></form></div>
}
export default function App(){
 const [user,setUser]=useState(null),[ready,setReady]=useState(false),[tab,setTab]=useState("chats"),[friends,setFriends]=useState([]),[incoming,setIncoming]=useState([]),[search,setSearch]=useState(""),[results,setResults]=useState([]),[active,setActive]=useState(null),[messages,setMessages]=useState([]),[draft,setDraft]=useState(""),[notice,setNotice]=useState(""),[edit,setEdit]=useState(false);
 const socket=useRef(null),bottom=useRef(null);
 useEffect(()=>{if(!localStorage.getItem("cg_token")){setReady(true);return}api.get("/auth/me").then(r=>setUser(r.data.user)).catch(()=>localStorage.removeItem("cg_token")).finally(()=>setReady(true))},[]);
 async function refresh(){const [f,r]=await Promise.all([api.get("/users/friends"),api.get("/friends/requests")]);setFriends(f.data.friends);setIncoming(r.data.incoming)}
 useEffect(()=>{if(user)refresh().catch(()=>{})},[user]);
 useEffect(()=>{if(!user)return;const s=io(BASE,{auth:{token:localStorage.getItem("cg_token")}});socket.current=s;s.on("new_message",m=>{if(active&&[String(m.sender?._id),String(m.receiver)].includes(String(active._id)))setMessages(old=>old.some(x=>x._id===m._id)?old:[...old,m])});return()=>s.disconnect()},[user,active?._id]);
 useEffect(()=>{if(!active){setMessages([]);return}api.get("/messages/"+active._id).then(r=>setMessages(r.data.messages)).catch(e=>setNotice(e.response?.data?.message||"Cannot load chat"))},[active?._id]);
 useEffect(()=>{bottom.current?.scrollIntoView({behavior:"smooth"})},[messages]);
 useEffect(()=>{if(search.trim().length<2){setResults([]);return}const t=setTimeout(()=>api.get("/users/search?q="+encodeURIComponent(search)).then(r=>setResults(r.data.users)).catch(()=>setResults([])),250);return()=>clearTimeout(t)},[search]);
 async function request(id){try{await api.post("/friends/request/"+id);setNotice("Friend request sent");setSearch("");setResults([]);await refresh()}catch(e){setNotice(e.response?.data?.message||"Could not send request")}}
 async function respond(id,action){try{await api.patch("/friends/requests/"+id,{action});await refresh()}catch(e){setNotice(e.response?.data?.message||"Could not update request")}}
 function send(e){e.preventDefault();if(!draft.trim()||!active)return;socket.current.emit("private_message",{to:active._id,text:draft.trim()},r=>{if(!r?.ok)setNotice(r?.message||"Message failed")});setDraft("")}
 function logout(){socket.current?.disconnect();localStorage.removeItem("cg_token");setUser(null);setActive(null)}
 if(!ready)return <div className="loading">Loading ChatGram…</div>;if(!user)return <Auth done={setUser}/>;
 return <div className="layout">
  <aside className="side"><h2>◎ ChatGram</h2><div className="me" onClick={()=>setEdit(true)}><Avatar u={user}/><span><b>{user.name}</b><small>@{user.username}</small></span></div><p className="label">MENU</p>{[["chats","▣","Messages"],["search","⌕","Find people"],["requests","♧","Requests"],["friends","♡","My friends"]].map(([id,ico,name])=><button className={tab===id?"nav active":"nav"} onClick={()=>setTab(id)} key={id}>{ico} {name}{id==="requests"&&incoming.length>0?" ("+incoming.length+")":""}</button>)}<div className="bottom"><button className="nav" onClick={()=>setEdit(true)}>⚙ Edit profile</button><button className="nav" onClick={logout}>↪ Log out</button></div></aside>
  <section className="list"><h2>{({chats:"Messages",search:"Find people",requests:"Friend requests",friends:"My friends"})[tab]}</h2>
   {tab==="chats"&&<><input placeholder="Search friends..." value={search} onChange={e=>setSearch(e.target.value)}/>{friends.filter(f=>(f.name+f.username).toLowerCase().includes(search.toLowerCase())).map(f=><button className={"person "+(active?._id===f._id?"chosen":"")} key={f._id} onClick={()=>setActive(f)}><Avatar u={f}/><span><b>{f.name}</b><small>@{f.username}</small></span></button>)}</>}
   {tab==="search"&&<><input placeholder="Search by name or username" value={search} onChange={e=>setSearch(e.target.value)}/>{results.map(p=><div className="person" key={p._id}><Avatar u={p}/><span><b>{p.name}</b><small>@{p.username}</small></span><button className="mini" onClick={()=>request(p._id)}>Add</button></div>)}</>}
   {tab==="requests"&&(incoming.length?incoming.map(r=><div className="person" key={r._id}><Avatar u={r.from}/><span><b>{r.from.name}</b><small>@{r.from.username}</small></span><button className="mini" onClick={()=>respond(r._id,"accept")}>Accept</button><button onClick={()=>respond(r._id,"reject")}>×</button></div>):<p className="muted">No incoming requests.</p>)}
   {tab==="friends"&&friends.map(f=><button className="person" key={f._id} onClick={()=>{setActive(f);setTab("chats")}}><Avatar u={f}/><span><b>{f.name}</b><small>@{f.username}</small></span></button>)}
  </section>
  <main className="chat">{active?<><header><Avatar u={active}/><span><b>{active.name}</b><small>@{active.username} · Friend</small></span></header><div className="messages">{messages.map(m=><div className={"msg "+(String(m.sender?._id||m.sender)===String(user._id)?"mine":"")} key={m._id}><div>{m.text}<small>{new Date(m.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></div></div>)}<div ref={bottom}/></div><form className="composer" onSubmit={send}><input placeholder={"Message "+active.name+"..."} value={draft} onChange={e=>setDraft(e.target.value)} maxLength="4000"/><button className="primary">Send ➤</button></form></>:<div className="welcome"><div>◎</div><h2>Your conversations, all in one place.</h2><p>Select a friend or find someone new.</p><button className="primary" onClick={()=>setTab("search")}>Find people</button></div>}</main>
  {notice&&<button className="toast" onClick={()=>setNotice("")}>{notice} ×</button>}
  {edit&&<Profile user={user} close={()=>setEdit(false)} save={setUser}/>}
 </div>
}
function Profile({user,close,save}){
 const [name,setName]=useState(user.name),[bio,setBio]=useState(user.bio||""),[file,setFile]=useState(null),[err,setErr]=useState("");
 async function submit(e){e.preventDefault();const fd=new FormData();fd.append("name",name);fd.append("bio",bio);if(file)fd.append("avatar",file);try{const r=await api.patch("/users/profile",fd);save(r.data.user);close()}catch(x){setErr(x.response?.data?.message||"Update failed")}}
 return <div className="shade"><form className="modal" onSubmit={submit}><button type="button" className="x" onClick={close}>×</button><h2>Edit profile</h2><label>Profile photo (JPG, PNG, WEBP; max 3 MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files[0])}/></label><label>Name<input value={name} onChange={e=>setName(e.target.value)} required/></label><label>Bio<textarea value={bio} onChange={e=>setBio(e.target.value)} maxLength="160"/></label><small>@{user.username}</small>{err&&<small className="error">{err}</small>}<button className="primary">Save profile</button></form></div>
}
