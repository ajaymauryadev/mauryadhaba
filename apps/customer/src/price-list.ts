import {categoryHindi,money,defaultDigitalMenu} from "../../../packages/shared/menu";
export type PriceItem={id:string;name:string;hindi:string;category:string;available:boolean;variants:{name:string;price:number}[];image?:string};
export type PriceData={items:PriceItem[];settings:{ordering:boolean;publicUrl:string;digitalMenu:typeof defaultDigitalMenu};updatedAt:string};
export const portion=(name:string,hi:boolean)=>hi?({"Quarter":"क्वार्टर","Half":"हाफ","Full":"फुल","Per piece":"प्रति पीस","Per plate":"प्रति प्लेट","Per glass":"प्रति गिलास","Per bottle":"प्रति बोतल","Fixed price":"एक मूल्य"} as Record<string,string>)[name]||name:name;
export const categoryName=(name:string,hi:boolean)=>hi?categoryHindi[name]||name:name;
export const price=money;
export const groups=(items:PriceItem[],showUnavailable=false)=>Object.entries(
  items.filter(i=>(showUnavailable||i.available)&&(showUnavailable||i.variants.length>0)).reduce((result,item)=>{
    (result[item.category]??=[]).push(item);return result;
  },{} as Record<string,PriceItem[]>)
);
export async function getPriceList():Promise<PriceData>{
  const response=await fetch("/api/price-list",{cache:"no-store"});
  if(!response.ok)throw new Error("Menu unavailable");
  return response.json();
}
