require('dotenv').config();
const { Pool }=require('pg');
const {spawnSync}=require('node:child_process');
const suites={
  security:{file:'tests/security.integration.test.cjs',env:'TEST_DATABASE_URL'},
  owner:{file:'tests/owner-auth.integration.test.cjs',env:'OWNER_TEST_DATABASE_URL'},
  user:{file:'tests/user-auth.integration.test.cjs',env:'USER_TEST_DATABASE_URL'},
  people:{file:'tests/people-accounts.integration.test.cjs',env:'PEOPLE_TEST_DATABASE_URL'},
  venue:{file:'tests/venue-management.integration.test.cjs',env:'VENUE_TEST_DATABASE_URL'},
  booking:{file:'tests/booking.integration.test.cjs',env:'BOOKING_TEST_DATABASE_URL'},
  upload:{file:'tests/uploads.integration.test.cjs',env:'UPLOAD_TEST_DATABASE_URL'},
  self:{file:'tests/self-service.integration.test.cjs',env:'SELF_TEST_DATABASE_URL'}
};
(async()=>{
  const selected=process.argv.slice(2);
  const names=selected.length?selected:Object.keys(suites);
  for(const name of names)if(!suites[name])throw new Error('Unknown integration suite. Use security, owner, user, people, venue, booking, upload or self.');
  const original=new URL(process.env.DATABASE_URL);
  const admin=new Pool({connectionString:original.toString(),connectionTimeoutMillis:3000,ssl:process.env.DB_SSL==='true'?{rejectUnauthorized:true}:false});
  try{
    for(const suiteName of names){
      const suite=suites[suiteName],name='eventmitra_'+suiteName+'_'+Date.now()+'_test';
      try{
        await admin.query('CREATE DATABASE "'+name+'"');
        const target=new URL(original);target.pathname='/'+name;
        const result=spawnSync(process.execPath,['--test',suite.file],{stdio:'inherit',env:{...process.env,[suite.env]:target.toString()}});
        if(result.status!==0)process.exitCode=result.status??1;
      }finally{await admin.query('DROP DATABASE IF EXISTS "'+name+'" WITH (FORCE)');}
    }
  }finally{await admin.end();}
})().catch(error=>{console.error(error.code||error.message);process.exitCode=1;});
