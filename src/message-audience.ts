export function messageAudience(role:string,search:string):{audience:string;audience_value:string}{
 const query=new URLSearchParams(search),company=query.get('company'),person=query.get('person'),valid=(id:string|null)=>id!==null&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
 if(role==='support')return {audience:'person',audience_value:valid(person)?person!:''}
 if(['owner','customer_success'].includes(role)&&valid(company))return {audience:'company',audience_value:company!}
 if(role==='customer_success')return {audience:'company',audience_value:''}
 return {audience:'everyone',audience_value:''}
}
