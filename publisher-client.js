import { publisherConfig } from './publisher-config.js';
export class PublisherClient {
  constructor(){
    this.base=publisherConfig.apiBase.replace(/\/$/,'');
    if(!this.base||new URL(this.base).protocol!=='https:')throw new Error('需要 HTTPS 数据服务地址。');
    this.token=null;this.loginName='';this.busy=false;this.error='';this.saved=null;this.onChange=()=>{};
  }
  get authenticated(){return !!this.token;}
  change(){this.onChange();}
  async request(path,options={}){
    let response;
    try{response=await fetch(`${this.base}${path}`,{...options,cache:'no-store',signal:AbortSignal.timeout(15000),headers:{...(this.token?{Authorization:`Bearer ${this.token}`} : {}),...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});}
    catch{throw new Error('暂时无法连接对话服务器，请稍后重试。未保存的内容仍在当前页面。');}
    const result=await response.json();
    if(!response.ok){if(response.status===401&&path!=='/api/login'){this.token=null;this.loginName='';this.change();}throw new Error(result.error||'请求失败，请稍后重试。');}
    return result;
  }
  async list(){return (await this.request('/api/conversations')).conversations;}
  async perform(action){
    if(this.busy)throw new Error('上一项操作尚未完成。');
    this.busy=true;this.error='';this.change();
    try{return await action();}catch(error){this.error=error.message;throw error;}finally{this.busy=false;this.change();}
  }
  async login(username,password){return this.perform(async()=>{const result=await this.request('/api/login',{method:'POST',body:JSON.stringify({username,password})});this.token=result.token;this.loginName=result.login;});}
  async logout(){return this.perform(async()=>{await this.request('/api/logout',{method:'POST'});this.token=null;this.loginName='';});}
  async publish(conversation,base){return this.perform(async()=>{const result=await this.request('/api/conversations',{method:'POST',body:JSON.stringify({conversation,baseVersion:base?.version??null})});this.saved=result.conversation;return result;});}
  async remove(conversation){return this.perform(()=>this.request('/api/conversations/delete',{method:'POST',body:JSON.stringify({id:conversation.id,baseVersion:conversation.version})}));}
  async changePassword(currentPassword,newPassword){return this.perform(async()=>{await this.request('/api/password',{method:'POST',body:JSON.stringify({currentPassword,newPassword})});this.token=null;this.loginName='';});}
  async export(){return this.request('/api/export');}
}
