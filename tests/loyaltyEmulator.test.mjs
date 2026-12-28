// Run only with local emulators and a disposable demo project. Never use live credentials.
import assert from 'node:assert/strict';
const projectId='demo-allshop-loyalty';
if(process.env.GCLOUD_PROJECT!==projectId || !['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_STORAGE_EMULATOR_HOST'].every(k=>/^127\.0\.0\.1:\d+$/.test(process.env[k]||''))) {
  throw Error('Run using the local emulator command documented in the release checklist.');
}
const {initializeApp:adminApp,deleteApp:deleteAdmin}=await import('firebase-admin/app');
const {getFirestore:adminFirestore}=await import('firebase-admin/firestore');
const {initializeApp,deleteApp}=await import('firebase/app');
const {getAuth,connectAuthEmulator,createUserWithEmailAndPassword}=await import('firebase/auth');
const {getFirestore,connectFirestoreEmulator,doc,getDoc,setDoc,updateDoc,terminate}=await import('firebase/firestore');
const {getStorage,connectStorageEmulator,ref,uploadBytes}=await import('firebase/storage');
const {prepareLoyaltyCheckout,prepareSaleSettlement,prepareLoyaltyReversal,setAmbassador}=await import('../src/server/loyaltyWallet.ts');
const admin=adminApp({projectId},'isolated-admin');
const db=adminFirestore(admin);
const apps=[],clients=[];
const endpoint=k=>process.env[k].split(':');
const makeClient=async(name)=>{
  const app=initializeApp({projectId,apiKey:'demo-api-key',storageBucket:projectId+'.appspot.com'},name);
  apps.push(app);
  const auth=getAuth(app);
  connectAuthEmulator(auth,'http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST,{disableWarnings:true});
  const firestore=getFirestore(app); clients.push(firestore);
  const [fh,fp]=endpoint('FIRESTORE_EMULATOR_HOST');connectFirestoreEmulator(firestore,fh,Number(fp));
  const storage=getStorage(app);const [sh,sp]=endpoint('FIREBASE_STORAGE_EMULATOR_HOST');connectStorageEmulator(storage,sh,Number(sp));
  const account=await createUserWithEmailAndPassword(auth,name+'@example.test','test password 123!');
  return {uid:account.user.uid,email:account.user.email,firestore,storage};
};
const deny=async fn=>assert.rejects(fn,e=>['permission-denied','storage/unauthorized'].includes(e?.code));
const profile=uid=>db.collection('loyalty_customer_profile_v1').doc(uid);
const receipt=(id,uid,e,used=0)=>db.collection('loyalty_checkout_receipts_v1').doc(id).set({loyaltyVersion:2,userId:uid,eligibility:e,coinsUsedCents:used});
try {
  const buyer=await makeClient('buyer'), ambassador=await makeClient('ambassador');
  const profileDoc=doc(buyer.firestore,'users',buyer.uid);
  const initial={uid:buyer.uid,email:buyer.email,tier:'Bronze',loyaltyPoints:0,totalSpent:0,pointsHistory:[]};
  await deny(()=>setDoc(profileDoc,{...initial,tier:'Mestre'}));
  await deny(()=>setDoc(profileDoc,{...initial,loyaltyPoints:10000}));
  await setDoc(profileDoc,initial);
  await updateDoc(profileDoc,{name:'Buyer test'});
  await deny(()=>updateDoc(profileDoc,{loyaltyPoints:10000}));
  await deny(()=>updateDoc(profileDoc,{tier:'Mestre'}));
  await deny(()=>getDoc(doc(buyer.firestore,'users',ambassador.uid)));
  for(const name of ['loyalty_customer_profile_v1','loyalty_coin_movements_v1','loyalty_checkout_receipts_v1','loyalty_sale_rewards_v1','products_inventory','stock_reservations']){
    await db.collection(name).doc('fixture').set({balanceCents:123,quantity:1});
    await deny(()=>getDoc(doc(buyer.firestore,name,'fixture')));
    await deny(()=>setDoc(doc(buyer.firestore,name,'fixture'),{balanceCents:999}));
  }
  await db.collection('products_public').doc('fixture').set({stock:1});
  assert.equal((await getDoc(doc(buyer.firestore,'products_public','fixture'))).data().stock,1);
  await deny(()=>updateDoc(doc(buyer.firestore,'products_public','fixture'),{stock:999}));
  const jpeg=new Uint8Array([255,216,255,217]);
  await uploadBytes(ref(buyer.storage,'reviews/'+buyer.uid+'/photo.jpg'),jpeg,{contentType:'image/jpeg'});
  await deny(()=>uploadBytes(ref(buyer.storage,'reviews/'+ambassador.uid+'/photo.jpg'),jpeg,{contentType:'image/jpeg'}));
  await deny(()=>uploadBytes(ref(buyer.storage,'reviews/'+buyer.uid+'/bad.png'),jpeg,{contentType:'image/png'}));
  await deny(()=>uploadBytes(ref(buyer.storage,'products_public/bad.jpg'),jpeg,{contentType:'image/jpeg'}));

  const now=Date.parse('2027-02-01T10:00:00Z');
  await db.collection('users').doc(ambassador.uid).set({tier:'Mestre',loyaltyPoints:0});
  await profile(ambassador.uid).set({activeTier:'Mestre',activeTierConfirmed:true,legacyTier:'Ouro',contributionCents:100000,balanceCents:100});
  await setAmbassador(db,ambassador.uid,true,now);
  const code=(await profile(ambassador.uid).get()).data().ambassadorCode;
  const checkout=(id,uid,coins,invite)=>db.runTransaction(async tx=>{const plan=await prepareLoyaltyCheckout(db,tx,uid,coins,invite,11500,false,now,id);plan.apply();return plan.eligibility;});
  // Parallel purchases cannot spend the same coins twice.
  const spends=await Promise.allSettled([checkout('spend-a',ambassador.uid,75),checkout('spend-b',ambassador.uid,75)]);
  assert.equal(spends.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await profile(ambassador.uid).get()).data().balanceCents,25);
  const spendId=spends[0].status==='fulfilled'?'spend-a':'spend-b';
  await receipt(spendId,ambassador.uid,spends.find(x=>x.status==='fulfilled').value,75);
  const reverse=(id,restore=true)=>db.runTransaction(async tx=>{const apply=await prepareLoyaltyReversal(db,tx,id,now,restore);apply();});
  await Promise.all([reverse(spendId),reverse(spendId)]);
  assert.equal((await profile(ambassador.uid).get()).data().balanceCents,100);
  const first=await checkout('first-order',buyer.uid,0,code);
  const second=await checkout('second-order',buyer.uid,0);
  await receipt('first-order',buyer.uid,first); await receipt('second-order',buyer.uid,second);
  const row={userId:buyer.uid,state:'eligible',paidCents:11500,contributionCents:2467};
  const settle=(id,e)=>db.runTransaction(async tx=>{const plan=await prepareSaleSettlement(db,tx,{...row,id},{loyaltyVersion:2,userId:buyer.uid,eligibility:e},'Bronze',now);assert(plan.changed);plan.apply();});
  const confirms=await Promise.allSettled([settle('first-order',first),settle('first-order',first)]);
  assert.equal(confirms.filter(x=>x.status==='fulfilled').length,1);
  await settle('second-order',second);
  assert.equal((await profile(ambassador.uid).get()).data().balanceCents,150);
  assert.equal((await db.collection('users').doc(buyer.uid).get()).data().loyaltyPoints,100);
  await reverse('first-order');
  assert.equal((await profile(buyer.uid).get()).data().qualifiedOrderId,'second-order');
  assert.equal((await db.collection('users').doc(buyer.uid).get()).data().loyaltyPoints,100);
  await reverse('second-order');
  assert.equal((await profile(ambassador.uid).get()).data().balanceCents,100);
  assert.equal((await db.collection('users').doc(buyer.uid).get()).data().loyaltyPoints,0);
  console.log('Emulator integration: Auth, Firestore, Storage, forged balances, concurrent debit and settlement, referral and repeat reversal passed.');
} finally {
  await Promise.all(clients.map(terminate));
  await Promise.all(apps.map(deleteApp));
  await db.terminate();
  await deleteAdmin(admin);
}
