module.exports = async function seedDemo(db) {
  const pos = {lat:12.9352, lng:77.6245};
  const city = await db.city.create({data:{name:'Bengaluru',state:'Karnataka',...pos}});
  const category = await db.category.create({data:{name:'Event Crew',slug:'event-crew',minHourlyWage:140,defaultDress:'Smart casual'}});
  await db.user.create({data:{
    phone:'+911234567890',role:'WORKER',workerProfile:{create:{
      fullName:'Aarav Sharma',collegeName:'Lakeside College',workStatus:'STUDENT',dob:'2003-05-14',
      bio:'Commerce student available for weekend events and guest services.',
      skillsJson:'["Event Crew","Guest Services"]',languagesJson:'["English","Kannada"]',
      homeLat:pos.lat,homeLng:pos.lng,kycStatus:'VERIFIED',verifiedBadge:true,
      reliabilityScore:96,tier:'GOLD',avgRating:4.9,completedShifts:12,
    }}
  }});
  const employer = await db.user.create({data:{
    phone:'+911234567891',role:'BUSINESS',businessProfile:{create:{
      companyName:'Orchard Events',businessType:'CATERING_EVENTS',kycStatus:'VERIFIED',avgRating:4.8
    }}
  },include:{businessProfile:true}});
  const businessId = employer.businessProfile.id;
  const venue = await db.venue.create({data:{
    businessId,cityId:city.id,name:'Orchard Convention Hall',address:'80 Feet Road, Koramangala, Bengaluru',
    ...pos,geofenceRadiusM:100
  }});
  const startAt = new Date(Date.now()+48*3600000);
  startAt.setUTCMinutes(30,0,0);
  await db.shift.create({data:{
    businessId,cityId:city.id,categoryId:category.id,venueId:venue.id,
    title:'Campus Summit Registration',roleName:'Event Crew',requiredHeadcount:1,
    description:'Welcome delegates, issue badges and guide guests to their sessions.',
    dressCode:'Smart casual',instantBook:false,startAt,endAt:new Date(+startAt+4*3600000),
    payType:'HOURLY',payRate:250,status:'OPEN',moderationStatus:'APPROVED'
  }});

};
