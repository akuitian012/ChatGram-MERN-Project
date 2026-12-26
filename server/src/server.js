import dotenv from "dotenv";
import { fileURLToPath } from "url";
import express from "express";
import http from "http";
import cors from "cors";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "path";
import fs from "fs";
import { Server } from "socket.io";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, "../.env")
});

console.log("Mongo URI loaded:", !!process.env.MONGO_URI);

const app = express();
const server = http.createServer(app);
const origin = process.env.CLIENT_URL || "http://localhost:5173";
app.use(cors({ origin, credentials: true }));
app.use(express.json());
fs.mkdirSync("uploads", { recursive: true });
app.use("/uploads", express.static(path.resolve("uploads")));

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  username: { type: String, required: true, unique: true, lowercase: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true, select: false },
  bio: { type: String, default: "", maxlength: 160 },
  avatar: { type: String, default: "" }
}, { timestamps: true });
const requestSchema = new mongoose.Schema({
  from: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  to: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending" }
}, { timestamps: true });
requestSchema.index({ from: 1, to: 1 }, { unique: true });
const messageSchema = new mongoose.Schema({
  key: { type: String, index: true, required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  receiver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  text: { type: String, required: true, maxlength: 4000 }
}, { timestamps: true });
const User = mongoose.model("User", userSchema);
const FriendRequest = mongoose.model("FriendRequest", requestSchema);
const Message = mongoose.model("Message", messageSchema);

const safeUser = u => ({ _id:u._id, name:u.name, username:u.username, email:u.email, bio:u.bio, avatar:u.avatar });
const chatKey = (a,b) => [String(a),String(b)].sort().join("_");
async function areFriends(a,b) {
  return !!(await FriendRequest.exists({ status:"accepted", $or:[{from:a,to:b},{from:b,to:a}] }));
}
function auth(req,res,next) {
  const token = (req.headers.authorization || "").replace(/^Bearer /,"");
  try { req.userId = jwt.verify(token,process.env.JWT_SECRET).userId; next(); }
  catch { res.status(401).json({message:"Please log in again"}); }
}
const storage = multer.diskStorage({
  destination: (_req,_file,cb) => cb(null,"uploads"),
  filename: (_req,file,cb) => cb(null,`${Date.now()}-${Math.round(Math.random()*1e9)}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({ storage, limits:{fileSize:3*1024*1024}, fileFilter:(_req,file,cb)=>cb(null,["image/jpeg","image/png","image/webp"].includes(file.mimetype)) });

app.get("/",(_req,res)=>res.json({message:"ChatGram API running"}));

app.post("/api/auth/signup",async(req,res)=>{
  try {
    const {name,username,email,password}=req.body;
    if(!name||!username||!email||!password) return res.status(400).json({message:"All fields are required"});
    if(password.length<8) return res.status(400).json({message:"Password must be at least 8 characters"});
    const un=username.toLowerCase().trim(), em=email.toLowerCase().trim();
    if(!/^[a-z0-9_]{3,24}$/.test(un)) return res.status(400).json({message:"Username: 3–24 letters, numbers or underscores"});
    if(await User.findOne({$or:[{email:em},{username:un}]})) return res.status(409).json({message:"Email or username already exists"});
    const user=await User.create({name,username:un,email:em,password:await bcrypt.hash(password,12)});
    const token=jwt.sign({userId:user._id},process.env.JWT_SECRET,{expiresIn:"7d"});
    res.status(201).json({token,user:safeUser(user)});
  } catch { res.status(500).json({message:"Could not create account"}); }
});
app.post("/api/auth/login",async(req,res)=>{
  const user=await User.findOne({email:String(req.body.email||"").toLowerCase().trim()}).select("+password");
  if(!user||!(await bcrypt.compare(req.body.password||"",user.password))) return res.status(401).json({message:"Invalid email or password"});
  const token=jwt.sign({userId:user._id},process.env.JWT_SECRET,{expiresIn:"7d"});
  res.json({token,user:safeUser(user)});
});
app.get("/api/auth/me",auth,async(req,res)=>{
  const user=await User.findById(req.userId);
  if(!user)return res.status(404).json({message:"User not found"});
  res.json({user:safeUser(user)});
});

app.get("/api/users/search",auth,async(req,res)=>{
  const q=String(req.query.q||"").trim();
  if(q.length<2)return res.json({users:[]});
  const escaped=q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const users=await User.find({_id:{$ne:req.userId},$or:[{name:{$regex:escaped,$options:"i"}},{username:{$regex:escaped,$options:"i"}}]}).limit(20);
  res.json({users:users.map(safeUser)});
});
app.patch("/api/users/profile",auth,upload.single("avatar"),async(req,res)=>{
  const update={};
  if(req.body.name)update.name=req.body.name.trim().slice(0,60);
  if(typeof req.body.bio==="string")update.bio=req.body.bio.trim().slice(0,160);
  if(req.file)update.avatar=`/uploads/${req.file.filename}`;
  const user=await User.findByIdAndUpdate(req.userId,update,{new:true,runValidators:true});
  res.json({user:safeUser(user)});
});
app.get("/api/users/friends",auth,async(req,res)=>{
  const rows=await FriendRequest.find({status:"accepted",$or:[{from:req.userId},{to:req.userId}]}).populate("from","name username avatar bio").populate("to","name username avatar bio");
  const friends=rows.map(r=>String(r.from._id)===String(req.userId)?r.to:r.from);
  res.json({friends:friends.map(safeUser)});
});

app.post("/api/friends/request/:id",auth,async(req,res)=>{
  if(String(req.params.id)===String(req.userId))return res.status(400).json({message:"You cannot add yourself"});
  if(!await User.exists({_id:req.params.id}))return res.status(404).json({message:"User not found"});
  const old=await FriendRequest.findOne({$or:[{from:req.userId,to:req.params.id},{from:req.params.id,to:req.userId}]});
  if(old?.status==="accepted")return res.status(409).json({message:"Already friends"});
  if(old?.status==="pending")return res.status(409).json({message:"A request is already pending"});
  if(old)await old.deleteOne();
  await FriendRequest.create({from:req.userId,to:req.params.id});
  res.status(201).json({message:"Friend request sent"});
});
app.get("/api/friends/requests",auth,async(req,res)=>{
  const [incoming,outgoing]=await Promise.all([
    FriendRequest.find({to:req.userId,status:"pending"}).populate("from","name username avatar bio"),
    FriendRequest.find({from:req.userId,status:"pending"}).populate("to","name username avatar bio")
  ]);
  res.json({incoming,outgoing});
});
app.patch("/api/friends/requests/:id",auth,async(req,res)=>{
  if(!["accept","reject"].includes(req.body.action))return res.status(400).json({message:"Invalid action"});
  const r=await FriendRequest.findOne({_id:req.params.id,to:req.userId,status:"pending"});
  if(!r)return res.status(404).json({message:"Request not found"});
  r.status=req.body.action==="accept"?"accepted":"rejected"; await r.save();
  res.json({message:`Request ${req.body.action}ed`});
});
app.get("/api/messages/:friendId",auth,async(req,res)=>{
  if(!await areFriends(req.userId,req.params.friendId))return res.status(403).json({message:"You can chat only with accepted friends"});
  const messages=await Message.find({key:chatKey(req.userId,req.params.friendId)}).sort({createdAt:1}).limit(300).populate("sender","name username avatar");
  res.json({messages});
});

const io=new Server(server,{cors:{origin,methods:["GET","POST"]}});
io.use((socket,next)=>{
  try { socket.userId=jwt.verify(socket.handshake.auth.token,process.env.JWT_SECRET).userId; next(); }
  catch { next(new Error("Unauthorized")); }
});
io.on("connection",socket=>{
  socket.join(String(socket.userId));
  socket.on("private_message",async({to,text},ack)=>{
    try {
      const body=String(text||"").trim();
      if(!to||!body||body.length>4000)throw new Error("Message must be 1–4000 characters");
      if(!await areFriends(socket.userId,to))throw new Error("You can message accepted friends only");
      const msg=await Message.create({key:chatKey(socket.userId,to),sender:socket.userId,receiver:to,text:body});
      const full=await msg.populate("sender","name username avatar");
      io.to(String(socket.userId)).to(String(to)).emit("new_message",full);
      ack?.({ok:true});
    } catch(e) { ack?.({ok:false,message:e.message}); }
  });
});
const PORT=process.env.PORT||5000;
mongoose.connect(process.env.MONGO_URI).then(()=>server.listen(PORT,()=>console.log(`ChatGram API on ${PORT}`))).catch(err=>{console.error(err);process.exit(1)});
