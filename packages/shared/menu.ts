export type Variant = {name:string;price:number};
export type MenuItem = {id:string;name:string;hindi:string;category:string;description:string;image:string;available:boolean;variants:Variant[];badge?:string};
export type CartLine = {itemId:string;variant:string;quantity:number;price:number;name:string;hindi:string;image:string};
export type Order = {id:string;tracking:string;token:string;name:string;mobile?:string;dining:string;table:string;note:string;lines:CartLine[];total:number;status:'pending'|'preparing'|'completed'|'rejected';createdAt:string};
export type Settings = {ordering:boolean;dineIn:boolean;parcel:boolean;tableRequired:boolean;publicUrl:string;retentionDays:number;digitalMenu?:{orderingLink:boolean;showPhotos:boolean;showUnavailable:boolean;welcome:boolean;welcomeMessage:string;displayName:string;tagline:string}};
export const defaultDigitalMenu = {orderingLink:true,showPhotos:false,showUnavailable:false,welcome:true,welcomeMessage:'आपका हार्दिक स्वागत है।',displayName:'Maurya Bhojnalaya',tagline:'घर जैसा स्वाद'};
export const publicPriceList = (items:MenuItem[], settings:Settings) => ({
  items:items.map(({id,name,hindi,category,available,variants,image})=>({id,name,hindi,category,available,variants,...(settings.digitalMenu?.showPhotos?{image}:{})})),
  settings:{ordering:settings.ordering,publicUrl:settings.publicUrl,digitalMenu:{...defaultDigitalMenu,...settings.digitalMenu}},
  updatedAt:new Date().toISOString()
});
export const categories=['All','Dal & Sabji','Rice','Roti','Drinks'];
export const categoryHindi:Record<string,string>={'All':'सभी','Dal & Sabji':'दाल और सब्ज़ी','Rice':'चावल','Roti':'रोटी','Drinks':'पेय पदार्थ'};
const portions=[{name:'Quarter',price:2500},{name:'Half',price:5000},{name:'Full',price:10000}];
export const seedMenu:MenuItem[]=[
 {id:'dal-fry',name:'Dal Fry',hindi:'दाल फ्राई',category:'Dal & Sabji',description:'Slow-cooked yellow dal, finished with a fragrant tadka.',image:'/images/dal.jpg',available:true,variants:portions,badge:'Dhaba favourite'},
 {id:'sabji',name:'Seasonal Sabji',hindi:'मौसमी सब्ज़ी',category:'Dal & Sabji',description:'Fresh seasonal vegetables, homestyle masala.',image:'/images/sabji.jpg',available:true,variants:portions},
 {id:'sadi-dal',name:'Sadi Dal',hindi:'सादी दाल',category:'Dal & Sabji',description:'Simple, comforting dal. Just like home.',image:'/images/dal.jpg',available:false,variants:[]},
 {id:'plain-rice',name:'Plain Rice',hindi:'सादा चावल',category:'Rice',description:'Light, fluffy and freshly steamed.',image:'/images/rice.jpg',available:true,variants:portions},
 {id:'fried-rice',name:'Fried Rice',hindi:'फ्राई चावल',category:'Rice',description:'Wok-tossed rice with vegetables and warming spices.',image:'/images/fried-rice.jpg',available:true,variants:[{name:'Half',price:6000},{name:'Full',price:12000}]},
 {id:'mix-chawal',name:'Mix Chawal',hindi:'मिक्स चावल',category:'Rice',description:'A hearty house rice preparation.',image:'/images/fried-rice.jpg',available:false,variants:[]},
 {id:'tawa-roti',name:'Tawa Roti',hindi:'तवा रोटी',category:'Roti',description:'Whole wheat roti, made fresh on the tawa.',image:'/images/roti-v2.jpg',available:true,variants:[{name:'Per piece',price:600}]},
 {id:'water',name:'Water Bottle',hindi:'पानी की बोतल',category:'Drinks',description:'Sizes and prices will be available soon.',image:'/images/water.jpg',available:false,variants:[]},
 {id:'cold-drinks',name:'Cold Drinks',hindi:'कोल्ड ड्रिंक्स',category:'Drinks',description:'Ask at the counter for today’s selection.',image:'/images/drinks.jpg',available:false,variants:[]}
];
export const money=(paise:number)=>'₹'+(paise/100).toLocaleString('en-IN',{maximumFractionDigits:2});

