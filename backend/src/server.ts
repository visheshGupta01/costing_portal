import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { PrismaClient, Prisma, Role, CostingStatus, ItemCategory } from "@prisma/client";
import { z } from "zod";

const app=express(), prisma=new PrismaClient();
app.use(helmet());
app.use(cors({origin:(process.env.CORS_ORIGIN||"http://localhost:3000").split(","),credentials:true}));
app.use(express.json({limit:"1mb"}));
const secret=process.env.JWT_SECRET;
if(!secret) throw new Error("JWT_SECRET must be configured");
type AuthRequest=Request & {user?:{id:string;role:Role;email:string}};
const asyncRoute=(fn:(req:AuthRequest,res:Response)=>Promise<unknown>)=>(req:Request,res:Response,next:NextFunction)=>Promise.resolve(fn(req as AuthRequest,res)).catch(next);
const auth=asyncRoute(async(req,res)=>{
 const h=req.headers.authorization;
 if(!h?.startsWith("Bearer ")) return res.status(401).json({message:"Authentication required"});
 try {
  const payload=jwt.verify(h.slice(7),secret) as jwt.JwtPayload;
  const user=await prisma.user.findUnique({where:{id:String(payload.sub)}});
  if(!user||!user.active) return res.status(401).json({message:"Session unavailable"});
  req.user={id:user.id,role:user.role,email:user.email};
  return (req as AuthRequest).user;
 } catch { return res.status(401).json({message:"Invalid or expired session"}); }
});
const requireAuth=(req:Request,res:Response,next:NextFunction)=>{void (async()=>{const h=req.headers.authorization;if(!h?.startsWith("Bearer "))return res.status(401).json({message:"Authentication required"});try{const p=jwt.verify(h.slice(7),secret) as jwt.JwtPayload;const u=await prisma.user.findUnique({where:{id:String(p.sub)}});if(!u||!u.active)return res.status(401).json({message:"Account unavailable"});(req as AuthRequest).user={id:u.id,role:u.role,email:u.email};next();}catch{return res.status(401).json({message:"Invalid or expired session"});}})().catch(next)};
const admin=(req:Request,res:Response,next:NextFunction)=>{if((req as AuthRequest).user?.role!=="ADMIN")return res.status(403).json({message:"Administrator access required"});next()};
const itemSchema=z.object({name:z.string().trim().min(1).max(180),quantity:z.coerce.number().min(0).default(1),rate:z.coerce.number().min(0).default(0)});
const inputSchema=z.object({
 buyer_name:z.string().trim().default(""),style_number:z.string().trim().default(""),description:z.string().default(""),
 width_cm:z.coerce.number().min(0).default(0),height_cm:z.coerce.number().min(0).default(0),quantity:z.coerce.number().int().positive().default(1),
 currency:z.enum(["USD","EUR","GBP"]).default("USD"),exchange_rate:z.coerce.number().positive().default(85),
 fabric_name:z.string().default(""),fabric_rate:z.coerce.number().min(0).default(0),fabric_consumption:z.coerce.number().min(0).default(0),fabric_wastage_percentage:z.coerce.number().min(0).default(0),
 accessories:z.array(itemSchema).default([]),processes:z.array(itemSchema).default([]),packaging:z.array(itemSchema).default([]),
 overhead_percentage:z.coerce.number().min(0).default(0),markup_percentage:z.coerce.number().min(0).default(0)
});
type CostInput=z.infer<typeof inputSchema>;
const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
function calculate(d:CostInput){
 const fabricBase=d.fabric_rate*d.fabric_consumption;
 const fabric=fabricBase*(1+d.fabric_wastage_percentage/100);
 const sum=(rows:CostInput["accessories"])=>rows.reduce((a,x)=>a+x.quantity*x.rate,0);
 const accessories=sum(d.accessories),processes=sum(d.processes.map(x=>({...x,quantity:1}))),packaging=sum(d.packaging);
 const basic=fabric+accessories+processes+packaging,overhead=basic*d.overhead_percentage/100,total=basic+overhead,markup=total*d.markup_percentage/100,selling=total+markup,foreign=selling/d.exchange_rate;
 return {fabric_base_cost:round(fabricBase),fabric_cost:round(fabric),accessories_cost:round(accessories),process_cost:round(processes),packaging_cost:round(packaging),basic_cost:round(basic),overhead_amount:round(overhead),total_cost:round(total),markup_amount:round(markup),selling_price_inr:round(selling),selling_price_foreign:round(foreign),order_value:round(foreign*d.quantity)};
}
const itemInclude={items:{orderBy:{sortOrder:"asc" as const}}};
function serialize(c:any){
 const base={...c,created_at:c.createdAt,updated_at:c.updatedAt,costing_number:c.costingNumber,buyer_name:c.buyerName,style_number:c.styleNumber,width_cm:Number(c.widthCm),height_cm:Number(c.heightCm),currency:c.currency,exchange_rate:Number(c.exchangeRate),fabric_name:c.fabricName,fabric_rate:Number(c.fabricRate),fabric_consumption:Number(c.fabricConsumption),fabric_wastage_percentage:Number(c.fabricWastagePercentage),overhead_percentage:Number(c.overheadPercentage),markup_percentage:Number(c.markupPercentage)};
 const rows=(category:ItemCategory)=>c.items.filter((i:any)=>i.category===category).map((i:any)=>({id:i.id,name:i.name,quantity:Number(i.quantity),rate:Number(i.rate),amount:Number(i.quantity)*Number(i.rate)}));
 const data={...base,accessories:rows("ACCESSORY"),processes:rows("PROCESS"),packaging:rows("PACKAGING")};
 return {...data,...calculate({buyer_name:data.buyerName,style_number:data.styleNumber,description:data.description,width_cm:data.width_cm,height_cm:data.height_cm,quantity:data.quantity,currency:data.currency,exchange_rate:data.exchange_rate,fabric_name:data.fabricName,fabric_rate:data.fabric_rate,fabric_consumption:data.fabric_consumption,fabric_wastage_percentage:data.fabric_wastage_percentage,overhead_percentage:data.overhead_percentage,markup_percentage:data.markup_percentage,accessories:data.accessories,processes:data.processes,packaging:data.packaging})};
}
function itemCreate(d:CostInput){return {create:[...d.accessories.map((x,i)=>({category:"ACCESSORY" as const,name:x.name,quantity:x.quantity,rate:x.rate,sortOrder:i})),...d.processes.map((x,i)=>({category:"PROCESS" as const,name:x.name,quantity:1,rate:x.rate,sortOrder:i})),...d.packaging.map((x,i)=>({category:"PACKAGING" as const,name:x.name,quantity:x.quantity,rate:x.rate,sortOrder:i}))]}}
function finalCheck(d:CostInput){return !!(d.buyer_name&&d.width_cm>0&&d.height_cm>0&&d.quantity>0&&d.fabric_name&&d.fabric_rate>=0&&d.fabric_consumption>0&&d.exchange_rate>0)}
app.get("/api/health",(_req,res)=>res.json({status:"ok"}));
app.post("/api/auth/login",asyncRoute(async(req,res)=>{
 const parsed=z.object({email:z.string().email(),password:z.string().min(1)}).safeParse(req.body);if(!parsed.success)return res.status(400).json({message:"Enter a valid email and password"});
 const u=await prisma.user.findUnique({where:{email:parsed.data.email.toLowerCase()}});if(!u||!u.active||!(await bcrypt.compare(parsed.data.password,u.passwordHash)))return res.status(401).json({message:"Incorrect email or password"});
 const token=jwt.sign({sub:u.id},secret,{expiresIn:(process.env.JWT_EXPIRES_IN||"8h") as jwt.SignOptions["expiresIn"]});
 res.json({access_token:token,token_type:"bearer",user:{id:u.id,name:u.name,email:u.email,role:u.role}});
}));
app.post("/api/auth/logout",requireAuth,(_req,res)=>res.json({success:true}));
app.get("/api/auth/me",requireAuth,asyncRoute(async(req,res)=>{const u=await prisma.user.findUniqueOrThrow({where:{id:(req as AuthRequest).user!.id}});res.json({id:u.id,name:u.name,email:u.email,role:u.role})}));
app.get("/api/dashboard/summary",requireAuth,asyncRoute(async(req,res)=>{
 const u=(req as AuthRequest).user!,where=u.role==="ADMIN"?{}:{createdById:u.id};const [total,drafts,month,recent]=await Promise.all([
 prisma.costing.count({where}),prisma.costing.count({where:{...where,status:"DRAFT"}}),
 prisma.costing.count({where:{...where,createdAt:{gte:new Date(new Date().getFullYear(),new Date().getMonth(),1)}}}),
 prisma.costing.findMany({where,orderBy:{updatedAt:"desc"},take:8,include:itemInclude})
 ]);res.json({total_costings:total,drafts,this_month:month,recent:recent.map(serialize)});
}));
app.get("/api/costings",requireAuth,asyncRoute(async(req,res)=>{
 const u=(req as AuthRequest).user!,q=String(req.query.search||"").trim(),status=String(req.query.status||"ALL");
 const where:Prisma.CostingWhereInput={...(u.role==="ADMIN"?{}:{createdById:u.id}),...(status==="DRAFT"||status==="FINAL"?{status}:{}),...(q?{OR:[{costingNumber:{contains:q,mode:"insensitive"}},{buyerName:{contains:q,mode:"insensitive"}},{styleNumber:{contains:q,mode:"insensitive"}}]}:{})};
 const rows=await prisma.costing.findMany({where,orderBy:{updatedAt:"desc"},include:itemInclude});res.json(rows.map(serialize));
}));
app.post("/api/costings",requireAuth,asyncRoute(async(req,res)=>{
 const p=inputSchema.safeParse(req.body);if(!p.success)return res.status(400).json({message:"Please check the costing fields",errors:p.error.flatten()});
 const d=p.data,final=req.query.final==="true";if(final&&!finalCheck(d))return res.status(422).json({message:"Complete buyer, dimensions, fabric and quantity details before saving as final"});
 const count=await prisma.costing.count();const c=await prisma.costing.create({data:{costingNumber:`CC-${String(count+1).padStart(4,"0")}`,buyerName:d.buyer_name,styleNumber:d.style_number,description:d.description,widthCm:d.width_cm,heightCm:d.height_cm,quantity:d.quantity,currency:d.currency,exchangeRate:d.exchange_rate,fabricName:d.fabric_name,fabricRate:d.fabric_rate,fabricConsumption:d.fabric_consumption,fabricWastagePercentage:d.fabric_wastage_percentage,overheadPercentage:d.overhead_percentage,markupPercentage:d.markup_percentage,status:final?"FINAL":"DRAFT",createdById:(req as AuthRequest).user!.id,items:itemCreate(d)},include:itemInclude});res.status(201).json(serialize(c));
}));
app.get("/api/costings/:id",requireAuth,asyncRoute(async(req,res)=>{
 const u=(req as AuthRequest).user!,c=await prisma.costing.findFirst({where:{id:req.params.id,...(u.role==="ADMIN"?{}:{createdById:u.id})},include:itemInclude});if(!c)return res.status(404).json({message:"Costing not found"});res.json(serialize(c));
}));
app.put("/api/costings/:id",requireAuth,asyncRoute(async(req,res)=>{
 const u=(req as AuthRequest).user!,p=inputSchema.safeParse(req.body);if(!p.success)return res.status(400).json({message:"Please check the costing fields",errors:p.error.flatten()});
 const existing=await prisma.costing.findFirst({where:{id:req.params.id,...(u.role==="ADMIN"?{}:{createdById:u.id})}});if(!existing)return res.status(404).json({message:"Costing not found"});
 const d=p.data,final=req.query.final==="true";if(final&&!finalCheck(d))return res.status(422).json({message:"Complete required fields before finalizing"});
 const c=await prisma.costing.update({where:{id:existing.id},data:{buyerName:d.buyer_name,styleNumber:d.style_number,description:d.description,widthCm:d.width_cm,heightCm:d.height_cm,quantity:d.quantity,currency:d.currency,exchangeRate:d.exchange_rate,fabricName:d.fabric_name,fabricRate:d.fabric_rate,fabricConsumption:d.fabric_consumption,fabricWastagePercentage:d.fabric_wastage_percentage,overheadPercentage:d.overhead_percentage,markupPercentage:d.markup_percentage,status:final?"FINAL":"DRAFT",items:{deleteMany:{},...itemCreate(d)}},include:itemInclude});res.json(serialize(c));
}));
app.post("/api/costings/:id/duplicate",requireAuth,asyncRoute(async(req,res)=>{
 const u=(req as AuthRequest).user!,src=await prisma.costing.findFirst({where:{id:req.params.id,...(u.role==="ADMIN"?{}:{createdById:u.id})},include:itemInclude});if(!src)return res.status(404).json({message:"Costing not found"});
 const count=await prisma.costing.count();const c=await prisma.costing.create({data:{costingNumber:`CC-${String(count+1).padStart(4,"0")}`,buyerName:src.buyerName,styleNumber:src.styleNumber,description:src.description,widthCm:src.widthCm,heightCm:src.heightCm,quantity:src.quantity,currency:src.currency,exchangeRate:src.exchangeRate,fabricName:src.fabricName,fabricRate:src.fabricRate,fabricConsumption:src.fabricConsumption,fabricWastagePercentage:src.fabricWastagePercentage,overheadPercentage:src.overheadPercentage,markupPercentage:src.markupPercentage,status:"DRAFT",createdById:u.id,items:{create:src.items.map(i=>({category:i.category,name:i.name,quantity:i.quantity,rate:i.rate,sortOrder:i.sortOrder}))}},include:itemInclude});res.status(201).json(serialize(c));
}));
app.delete("/api/costings/:id",requireAuth,asyncRoute(async(req,res)=>{
 const u=(req as AuthRequest).user!,c=await prisma.costing.findFirst({where:{id:req.params.id,...(u.role==="ADMIN"?{}:{createdById:u.id})}});if(!c)return res.status(404).json({message:"Costing not found"});await prisma.costing.delete({where:{id:c.id}});res.json({success:true});
}));
app.get("/api/admin/users",requireAuth,admin,asyncRoute(async(_req,res)=>{const users=await prisma.user.findMany({orderBy:{createdAt:"desc"},select:{id:true,name:true,email:true,role:true,active:true,createdAt:true}});res.json(users)}));
app.post("/api/admin/users",requireAuth,admin,asyncRoute(async(req,res)=>{
 const p=z.object({name:z.string().trim().min(1),email:z.string().email(),password:z.string().min(8),role:z.enum(["ADMIN","USER"]).default("USER")}).safeParse(req.body);if(!p.success)return res.status(400).json({message:"Enter valid user details"});
 const exists=await prisma.user.findUnique({where:{email:p.data.email.toLowerCase()}});if(exists)return res.status(409).json({message:"Email already exists"});
 const u=await prisma.user.create({data:{name:p.data.name,email:p.data.email.toLowerCase(),passwordHash:await bcrypt.hash(p.data.password,12),role:p.data.role},select:{id:true,name:true,email:true,role:true,active:true}});res.status(201).json(u);
}));
app.patch("/api/admin/users/:id/active",requireAuth,admin,asyncRoute(async(req,res)=>{
 const active=z.coerce.boolean().parse(req.body.active),actor=(req as AuthRequest).user!;if(actor.id===req.params.id&&!active)return res.status(400).json({message:"You cannot deactivate your own account"});
 const u=await prisma.user.update({where:{id:req.params.id},data:{active},select:{id:true,name:true,email:true,role:true,active:true}});res.json(u);
}));
app.use((err:unknown,_req:Request,res:Response,_next:NextFunction)=>{console.error(err);res.status(500).json({message:"Something went wrong. Please try again."})});
const port=Number(process.env.PORT||4000);
async function start(){
 await prisma.$connect();
 if(process.env.ADMIN_EMAIL&&process.env.ADMIN_PASSWORD){
  const email=process.env.ADMIN_EMAIL.toLowerCase(),found=await prisma.user.findUnique({where:{email}});
  if(!found)await prisma.user.create({data:{name:process.env.ADMIN_NAME||"Administrator",email,passwordHash:await bcrypt.hash(process.env.ADMIN_PASSWORD,12),role:"ADMIN"}});
 }
 app.listen(port,()=>console.log(`Costing Portal API listening on :${port}`));
}
start().catch(e=>{console.error("Failed to start API",e);process.exit(1)});
