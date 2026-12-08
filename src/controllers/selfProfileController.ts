import { Request,Response } from 'express';
import { PersonKind } from '../types/management';
import { SelfProfileActor } from '../types/selfService';
import { ownerCookieName,ownerCookieOptions,ownerSessionToken } from '../middleware/ownerAuth';
import { userCookieName,userCookieOptions,userSessionToken } from '../middleware/userAuth';
import { handler } from './securityValidation';
import { selfProfileInput } from './selfServiceValidation';
import { getSelfProfile,writeSelfProfile } from '../services/selfProfileService';
import { success } from '../utils/response';
import { httpError } from '../utils/httpError';

export function selfProfileController(kind:PersonKind){
  const actor=(req:Request,res:Response):SelfProfileActor=>({type:kind,id:res.locals[kind][`${kind}_id`],token:kind==='owner'?ownerSessionToken(req):userSessionToken(req)});
  const clear=(res:Response)=>res.clearCookie(kind==='owner'?ownerCookieName:userCookieName,kind==='owner'?ownerCookieOptions:userCookieOptions);
  const noQuery=(req:Request)=>{if(Object.keys(req.query).length)httpError(400,'Profile APIs use the authenticated identity and accept no query parameters');};
  return {
    get:handler(async(req,res)=>{noQuery(req);success(res,'Basic profile',await getSelfProfile(actor(req,res)));}),
    update:handler(async(req,res)=>{noQuery(req);const input=selfProfileInput(kind,req.body),result=await writeSelfProfile(actor(req,res),input);if(result.session_revoked)clear(res);success(res,'Profile updated',result);}),
    remove:handler(async(req,res)=>{noQuery(req);if(req.body!==undefined&&(!req.body||typeof req.body!=='object'||Array.isArray(req.body)||Object.keys(req.body).length))httpError(400,'DELETE profile accepts no body');const result=await writeSelfProfile(actor(req,res),{},true);clear(res);success(res,'Profile soft deleted',result);}),
  };
}
