const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {randomBytes}=require('node:crypto');
const url=process.env.SELF_TEST_DATABASE_URL;

test('Self-service profiles, bank edits, soft deletion and booking calendars',{skip:!url&&'Set SELF_TEST_DATABASE_URL to a fresh isolated *_test database'},async t=>{
  assert.match(new URL(url).pathname,/_test$/);process.env.DATABASE_URL=url;process.env.NODE_ENV='test';
  const {pool}=require('../dist/config/database'),{runMigrations}=require('../dist/migrations/runMigrations'),{generateId}=require('../dist/utils/id'),{hashPassword,digest}=require('../dist/security/password');
  let server;t.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await pool.end();});
  assert.equal((await pool.query("SELECT to_regclass('public.owner') AS existing")).rows[0].existing,null);await runMigrations();
  const password='Self-test-'+randomBytes(16).toString('hex'),hash=await hashPassword(password);
  const profiles={user:[],owner:[]},cookies={user:[],owner:[]};
  for(let i=0;i<2;i++){
    const user={id:generateId(),phone:'987680000'+(i+1),email:'self-user-'+i+'@example.test'},owner={id:generateId(),phone:'987690000'+(i+1),email:'self-owner-'+i+'@example.test',username:'self_owner_'+i};
    await pool.query(`INSERT INTO public."user"(user_id,country_code,user_phone_number,user_name,email,gender) VALUES($1,'+91',$2,'Self User',$3,'m')`,[user.id,user.phone,user.email]);
    await pool.query(`INSERT INTO public.owner(owner_id,country_code,owner_phone_number,owner_name,user_name,email,password,gender,status,doc_json,doc_number,is_email_verified,is_phone_number_verified)
      VALUES($1,'+91',$2,'Self Owner',$3,$4,$5,'f','verified','{"secret":"document-data"}','PRIVATE-DOCUMENT',true,true)`,[owner.id,owner.phone,owner.username,owner.email,hash]);
    profiles.user.push(user);profiles.owner.push(owner);
  }
  const {app}=require('../dist/app');server=app.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
  async function request(path,method='GET',body,cookie,extra={}){const res=await fetch(base+path,{method,headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{}),...extra},body:body!==undefined?JSON.stringify(body):undefined});return {...await res.json(),status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],headers:res.headers};}
  async function login(kind,index){const record=profiles[kind][index];let result;if(kind==='owner')result=await request('/api/owner/auth/login','POST',{email:record.email,password});else{const challenge=await request('/api/user/auth/login','POST',{country_code:'+91',user_phone_number:record.phone});assert.equal(challenge.status,200);result=await request('/api/user/auth/verify-otp','POST',{otp:'1111',otp_token:challenge.data.otp_token});}assert.equal(result.status,200);cookies[kind][index]=result.cookie;return result;}
  for(const kind of ['user','owner'])for(let i=0;i<2;i++)await login(kind,i);
  const self=(kind,path,method='GET',body,index=0)=>request(`/api/${kind}${path}`,method,body,cookies[kind][index]);
  const bank={account_number:'0000011122',account_holder_name:'Account Holder',ifsc_code:'SBIN0001234',branch_name:'Central',branch_address:'Central branch',passbook_image:null,is_default:true};
  const bankIds={};
  await t.test('Users and owners edit all own bank fields, without crossing account boundaries',async()=>{
    for(const kind of ['user','owner']){
      const added=await self(kind,'/accounts','POST',bank);assert.equal(added.status,201,added.message);const id=added.data[`${kind}_account_id`];bankIds[kind]=id;
      const edited=await self(kind,'/accounts/'+id,'PUT',{account_number:'0000011133',account_holder_name:'Edited Holder',ifsc_code:'hdfc0001234',branch_name:'Updated',branch_address:'New address',passbook_image:'https://example.test/'+ 'p'.repeat(250),is_default:true});
      assert.equal(edited.status,200,edited.message);assert.equal(edited.data.account_number,'0000011133');assert.equal(edited.data.ifsc_code,'HDFC0001234');assert.equal(edited.data.branch_address,'New address');assert.ok(edited.data.passbook_image.length>150);
      assert.equal((await self(kind,'/accounts/'+id,'PUT',{passbook_image:null})).data.passbook_image,null);
      assert.equal((await self(kind,'/accounts/'+id,'PUT',{branch_name:'Stolen'},1)).status,404);
      for(const input of [{[kind+'_id']:profiles[kind][1].id},{account_number:123},{ifsc_code:'bad'},{branch_address:''},{is_default:'true'},{passbook_image:'x'.repeat(2049)},{}])assert.equal((await self(kind,'/accounts/'+id,'PUT',input)).status,400);
      const second=await self(kind,'/accounts','POST',{...bank,account_number:'0000011144'});assert.equal(second.status,201);
      assert.equal((await self(kind,'/accounts/'+id,'PUT',{account_number:'0000011144',is_default:true})).status,409);
      assert.equal((await self(kind,'/accounts?is_default=true')).data.items[0][`${kind}_account_id`],second.data[`${kind}_account_id`],'Failed bank edit does not change defaults');
    }
  });
  await t.test('Basic profile get/update is scoped, validated and cannot edit protected fields',async()=>{
    for(const kind of ['user','owner']){
      assert.equal((await request(`/api/${kind}/profile`)).status,401);
      const before=await self(kind,'/profile');assert.equal(before.status,200);assert.equal(before.data[kind+'_id'],profiles[kind][0].id);assert.equal(before.data.deleted_at,null);
      for(const secret of ['password','password_hash','doc_json','doc_number','doc_image','reason'])assert.equal(before.data[secret],undefined);
      const updated=await self(kind,'/profile','PUT',{[kind==='owner'?'owner_name':'user_name']:'Updated "Name"',profile_image:'uploads/profile.png',whatsapp_number:'9876000011',alternative_number:null,gender:'f'});
      assert.equal(updated.status,200,updated.message);assert.equal(updated.data.profile.profile_image,'uploads/profile.png');assert.equal(updated.data.session_revoked,false);assert.equal((await self(kind,'/profile')).status,200);
      for(const body of [{status:'verified'},{is_active:true},{kyc_verification:true},{deleted_at:'2027-01-01'},{owner_id:profiles.owner[1].id},{user_id:profiles.user[1].id},{password},{doc_number:'forged'},{gender:'x'},{profile_image:123},{country_code:'+123',[(kind+'_phone_number')]:'123456789012345'},{}])assert.equal((await self(kind,'/profile','PUT',body)).status,400,JSON.stringify(body));
      assert.equal((await self(kind,'/profile?'+kind+'_id='+profiles[kind][1].id)).status,400);
      assert.equal((await request(`/api/${kind}/profile`,'PUT',{profile_image:'bad'},cookies[kind][0],{origin:'https://evil.example'})).status,403);
    }
    assert.equal((await self('owner','/profile','PUT',{user_name:profiles.owner[1].username.toUpperCase()})).status,409);
    assert.equal((await self('user','/profile','PUT',{email:profiles.user[1].email})).status,409);
    assert.equal((await self('owner','/profile')).status,200,'Failed update does not revoke authentication');
  });
  await t.test('Credential/contact updates reset verification and revoke existing sessions/challenges',async()=>{
    const oldUser=cookies.user[0],challenge=await request('/api/user/auth/login','POST',{country_code:'+91',user_phone_number:profiles.user[0].phone});
    const user=await self('user','/profile','PUT',{user_phone_number:'9876800090'});assert.equal(user.status,200);assert.equal(user.data.session_revoked,true);assert.equal(user.data.profile.is_phone_number_verified,false);assert.match(user.headers.get('set-cookie'),/Expires=Thu, 01 Jan 1970/);
    assert.equal((await request('/api/user/profile','GET',undefined,oldUser)).status,401);assert.equal((await request('/api/user/auth/verify-otp','POST',{otp:'1111',otp_token:challenge.data.otp_token})).status,401);
    profiles.user[0].phone='9876800090';await login('user',0);
    const oldOwner=cookies.owner[0],proof=await request('/api/owner/auth/send-otp','POST',{type:'email',email:profiles.owner[0].email});
    const owner=await self('owner','/profile','PUT',{user_name:'renamed_self_owner',email:'changed-owner@example.test',address:'Updated owner address',lat:0,long:0});assert.equal(owner.status,200);assert.equal(owner.data.session_revoked,true);assert.equal(owner.data.profile.is_email_verified,false);
    assert.equal((await request('/api/owner/profile','GET',undefined,oldOwner)).status,401);assert.equal((await request('/api/owner/auth/verify-otp','POST',{otp:'1111',otp_token:proof.data.otp_token})).status,401);
    profiles.owner[0].email='changed-owner@example.test';const fresh=await login('owner',0);
    assert.equal((await request('/api/owner/profile','GET',undefined,undefined,{authorization:'Bearer '+fresh.data.access_token})).status,200);
  });
  const venues=[generateId(),generateId()];for(let i=0;i<2;i++)await pool.query("INSERT INTO public.venue_details(venue_id,owner_id,venue_name,status,is_active) VALUES($1,$2,$3,'Active',true)",[venues[i],profiles.owner[i].id,'Calendar Hall '+i]);
  const events={};
  async function event(key,user,venue,from,to,status='Accepted'){
    const id=generateId();events[key]=id;await pool.query(`INSERT INTO public.booking(booking_id,user_id,venue_id,booking_from,booking_to,booking_status,payment_state,is_advance_paid)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[id,profiles.user[user].id,venues[venue],from,to,status,status==='Accepted'?'paid':'awaiting_acceptance',status==='Accepted']);
  }
  await event('overnight',0,0,'2027-02-28T18:00:00Z','2027-03-01T02:30:00Z');
  await event('startsMidnight',0,0,'2027-03-01T18:30:00Z','2027-03-02T02:30:00Z');
  await event('endsMidnight',0,0,'2027-03-01T12:30:00Z','2027-03-01T18:30:00Z');
  await event('cancelled',0,0,'2027-03-08T04:30:00Z','2027-03-08T10:30:00Z','Cancelled');
  await event('otherUser',1,0,'2027-03-01T04:30:00Z','2027-03-01T06:30:00Z','Requested');
  await event('otherOwner',0,1,'2027-03-01T04:30:00Z','2027-03-01T06:30:00Z','Requested');
  await event('unrelated',1,1,'2027-03-03T04:30:00Z','2027-03-03T06:30:00Z','Requested');
  await event('dst',0,0,'2027-11-07T04:00:00Z','2027-11-08T05:00:00Z');
  await t.test('Month/date/day calendars preserve scope, midnight boundaries, counts and pagination',async()=>{
    for(const kind of ['user','owner']){
      const calendar=query=>self(kind,'/bookings/calendar?'+query);
      const month=await calendar('month=2027-03&limit=1');assert.equal(month.status,200,month.message);assert.equal(month.data.total,5);assert.equal(month.data.items.length,1);assert.equal(month.data.totalPages,5);assert.equal(month.data.days.length,31);assert.equal(month.data.days[0].booking_count,3,'Day counts include the whole result, not only the page');
      const full=await calendar('month=2027-03');const ids=full.data.items.map(row=>row.booking_id);assert.ok(!ids.includes(events.unrelated));assert.ok(!ids.includes(events[kind==='user'?'otherUser':'otherOwner']));assert.ok(ids.includes(events[kind==='user'?'otherOwner':'otherUser']));
      assert.ok(full.data.items.every(row=>row.contact_email===undefined&&row.user_id===undefined&&row.owner_id===undefined));
      const day=await calendar('date=2027-03-01');assert.equal(day.data.total,3);assert.ok(day.data.items.some(row=>row.booking_id===events.overnight),'An event starting before the month is still returned');assert.ok(!day.data.items.some(row=>row.booking_id===events.startsMidnight));assert.ok(day.data.items.some(row=>row.booking_id===events.endsMidnight));
      const tuesday=await calendar('date=2027-03-02');assert.equal(tuesday.data.total,1);assert.equal(tuesday.data.items[0].booking_id,events.startsMidnight,'Ending at midnight does not count the next day');
      const weekday=await calendar('month=2027-03&day=monday');assert.equal(weekday.data.total,4);assert.equal(weekday.data.days.length,5);assert.ok(weekday.data.days.every(row=>row.day==='Monday'));
      assert.equal((await calendar('month=2027-03&day=1')).data.total,3);
      assert.equal((await calendar('month=2027-03&booking_status=Cancelled')).data.total,1);
      assert.equal((await calendar('date=2027-03-01&payment_state=paid')).data.total,2);
      const filtered=await calendar('date=2027-03-01&venue_id='+venues[0]);assert.equal(filtered.data.total,kind==='user'?2:3);
      assert.equal((await calendar('month=2027-03&page=2&limit=1')).data.hasPreviousPage,true);
      assert.equal((await calendar('month=2028-02')).data.days.length,29);
      assert.equal((await calendar('month=2027-03&page=99')).data.items.length,0);
      assert.equal((await calendar('date=2027-03-01&time_zone=UTC')).data.total,4);
      const dst=await calendar('date=2027-11-07&time_zone=America%2FNew_York');assert.equal(dst.data.total,1);assert.deepEqual(dst.data.items[0].calendar_dates,['2027-11-07']);assert.equal((await calendar('date=2027-11-08&time_zone=America%2FNew_York')).data.total,0);
      assert.match((await self(kind,'/bookings/calendar')).data.month,/^[0-9]{4}-[0-9]{2}$/);
      for(const bad of ['month=2027-13','date=2027-02-30','month=2027-03&date=2027-02-20','month=2027-02&day=30','day=1','day=0','day=weekend','month=2027-03&month=2027-04','time_zone=invalid','limit=501','page=0','user_id=other','owner_id=other'])assert.equal((await calendar(bad)).status,400,bad);
    }
    await assert.rejects(require('../dist/services/bookingCalendarService').getBookingCalendar({type:'user',id:profiles.user[0].id,token:'a'.repeat(64)},{month:'2027-03',from_date:'2027-03-01',to_date:'2027-03-31',time_zone:'UTC',page:1,limit:20}),/Authentication required/);
  });
  await t.test('Soft deletion retains history, revokes sessions, clears devices and hides deleted owners venues',async()=>{
    for(const kind of ['user','owner']){
      const id=profiles[kind][0].id,table=kind==='user'?'"user"':'owner';
      const proof=await request(`/api/${kind}/auth/${kind==='user'?'login':'send-otp'}`,'POST',kind==='user'?{country_code:'+91',user_phone_number:profiles.user[0].phone}:{type:'email',email:profiles.owner[0].email});
      assert.equal(proof.status,200);
      await self(kind,'/notifications/devices','POST',{token:kind+'-device-'+randomBytes(20).toString('hex'),platform:'web'});
      await pool.query("INSERT INTO public.notification_outbox(delivery_id,event_key,channel,recipient_key,recipient_type,recipient_id,payload) VALUES($1,'self-delete-test','push',$2,$3,$4,'{}')",[generateId(),kind+':'+id,kind,id]);
      assert.equal((await self(kind,'/profile','DELETE',{[kind+'_id']:profiles[kind][1].id})).status,400);
      const deleted=await self(kind,'/profile','DELETE');assert.equal(deleted.status,200,deleted.message);assert.equal(deleted.data.profile.status,'deleted');assert.ok(deleted.data.profile.deleted_at);assert.equal(deleted.data.session_revoked,true);assert.match(deleted.headers.get('set-cookie'),/Expires=Thu, 01 Jan 1970/);
      const row=(await pool.query(`SELECT * FROM public.${table} WHERE ${kind}_id=$1`,[id])).rows[0];assert.ok(row);assert.equal(row.status,'deleted');if(kind==='user')assert.equal(row.is_active,false);
      assert.equal((await pool.query(`SELECT count(*)::int AS n FROM public.${kind}_account_details WHERE ${kind}_id=$1`,[id])).rows[0].n,2);
      assert.ok((await pool.query(`SELECT 1 FROM public.booking WHERE ${kind}_id=$1`,[id])).rowCount);
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM public.notification_devices WHERE recipient_type=$1 AND recipient_id=$2',[kind,id])).rows[0].n,0);
      assert.equal((await pool.query("SELECT status FROM public.notification_outbox WHERE event_key='self-delete-test' AND recipient_type=$1",[kind])).rows[0].status,'skipped');
      for(const path of ['/profile','/accounts','/bookings/calendar?month=2027-03'])assert.equal((await self(kind,path)).status,401);
      assert.equal((await self(kind,'/profile','GET',undefined,1)).status,200);
      const stale=await request(`/api/${kind}/auth/verify-otp`,'POST',{otp:'1111',otp_token:proof.data.otp_token});
      assert.equal(stale.status,401,'An OTP issued before deletion cannot create a new session');assert.equal(stale.cookie,undefined);
      const challenges=(await pool.query(`SELECT count(*)::int AS n FROM public.${kind}_phone_verification`)).rows[0].n;
      if(kind==='user'){
        for(const action of ['login','resend-otp']){
          const blocked=await request('/api/user/auth/'+action,'POST',{country_code:'+91',user_phone_number:profiles.user[0].phone});
          assert.equal(blocked.status,403,'Deleted users must be rejected before an OTP challenge is issued');
          assert.equal(blocked.data,null);assert.equal(blocked.cookie,undefined);
        }
      }else{
        for(const identity of [{email:profiles.owner[0].email},{user_name:'renamed_self_owner'}]){
          const blocked=await request('/api/owner/auth/login','POST',{...identity,password});assert.equal(blocked.status,401);assert.equal(blocked.cookie,undefined);
        }
        const blocked=await request('/api/owner/auth/send-otp','POST',{type:'email',email:profiles.owner[0].email});assert.equal(blocked.status,403);assert.equal(blocked.data,null);
      }
      assert.equal((await pool.query(`SELECT count(*)::int AS n FROM public.${kind}_phone_verification`)).rows[0].n,challenges,'Rejected login/resend does not insert another OTP challenge');
      assert.equal((await pool.query(`SELECT count(*)::int AS n FROM public.${kind}_sessions WHERE ${kind}_id=$1`,[id])).rows[0].n,0);
    }
    assert.equal((await self('user','/venues?search=Calendar%20Hall%200','GET',undefined,1)).data.total,0);
  });
  await t.test('A deletion timestamp also blocks login, outstanding OTPs and existing sessions',async()=>{
    for(const kind of ['user','owner']){
      const profile=profiles[kind][1],table=kind==='user'?'"user"':'owner';
      const body=kind==='user'?{country_code:'+91',user_phone_number:profile.phone}:{type:'email',email:profile.email};
      const proof=await request(`/api/${kind}/auth/${kind==='user'?'login':'send-otp'}`,'POST',body);assert.equal(proof.status,200);
      const reset=kind==='owner'?await request('/api/owner/auth/forgot-password','POST',body):null;
      if(reset)assert.equal(reset.status,200);
      await pool.query(`UPDATE public.${table} SET deleted_at=now() WHERE ${kind}_id=$1`,[profile.id]);
      const row=(await pool.query(`SELECT status FROM public.${table} WHERE ${kind}_id=$1`,[profile.id])).rows[0];assert.notEqual(row.status,'deleted','Test the timestamp independently of status');
      assert.equal((await self(kind,'/profile','GET',undefined,1)).status,401,'A pre-existing session cannot authenticate a marked account');
      const stale=await request(`/api/${kind}/auth/verify-otp`,'POST',{otp:'1111',otp_token:proof.data.otp_token});assert.equal(stale.status,401);assert.equal(stale.cookie,undefined);
      if(kind==='user'){
        for(const action of ['login','resend-otp'])assert.equal((await request('/api/user/auth/'+action,'POST',body)).status,403);
      }else{
        for(const identity of [{email:profile.email},{user_name:profile.username}])assert.equal((await request('/api/owner/auth/login','POST',{...identity,password})).status,401);
        assert.equal((await request('/api/owner/auth/send-otp','POST',body)).status,403);
        const verified=await request('/api/owner/auth/verify-otp','POST',{otp:'1111',otp_token:reset.data.otp_token});assert.equal(verified.status,200);assert.equal(verified.data.access_token,undefined);
        assert.equal((await request('/api/owner/auth/reset-password','POST',{otp_token:reset.data.otp_token,new_password:'NeverApplied123!'})).status,401,'Password reset cannot reactivate a deleted account');
      }
    }
  });
  await runMigrations();
});
