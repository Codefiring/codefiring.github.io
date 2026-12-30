import { publisherConfig } from './publisher-config.js';

function sameConversation(a,b) {
  return !!a && !!b && ['id','title','summary','date','markdown','tags'].every(key => JSON.stringify(a[key])===JSON.stringify(b[key]));
}
export class PublisherClient {
  constructor() {
    this.base=publisherConfig.apiBase.replace(/\/$/,'');
    if(this.base && (new URL(this.base).protocol!=='https:' || new URL(this.base).username || new URL(this.base).password || new URL(this.base).search || new URL(this.base).hash))throw new Error('发布服务必须配置为 HTTPS 地址。');
    this.origin=this.base ? new URL(this.base).origin : '';
    this.token=null;this.loginName='';this.content=null;this.busy=false;this.error='';this.pending=null;this.onChange=()=>{};
  }
  get configured(){return !!this.base;}
  get authenticated(){return !!this.token;}
  change(){this.onChange();}
  async request(path,options={}) {
    const response=await fetch(`${this.base}${path}`,{...options,cache:'no-store',signal:AbortSignal.timeout(30000),headers:{Authorization:`Bearer ${this.token}`,...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
    const result=await response.json();
    if(!response.ok){if(response.status===401){this.token=null;this.loginName='';this.change();}throw new Error(result.error||'请求失败，请稍后重试。');}
    return result;
  }
  async login() {
    if(!this.configured||this.busy)return;
    this.error='';
    const nonce=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
    const popup=window.open('about:blank','github-publisher-login','popup,width=620,height=760');
    if(!popup){this.error='浏览器阻止了登录窗口，请允许弹出窗口后重试。';this.change();return;}
    this.busy=true;this.change();
    try {
      const health=await fetch(`${this.base}/health`,{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!health.ok){const status=await health.json();throw new Error(status.error||'发布服务尚未就绪。');}
      popup.location.href=`${this.base}/auth/start?nonce=${nonce}`;
      const identity=await new Promise((resolve,reject)=>{
        const clean=()=>{window.removeEventListener('message',receive);clearInterval(closed);clearTimeout(timeout);};
        const receive=event=>{
          if(event.origin!==this.origin||event.source!==popup||event.data?.type!=='publisher-auth'||event.data.nonce!==nonce)return;
          clean();popup.close();event.data.error?reject(new Error(event.data.error)):resolve(event.data);
        };
        window.addEventListener('message',receive);
        const closed=setInterval(()=>{if(popup.closed){clean();reject(new Error('登录窗口已关闭，请重新登录。'));}},1000);
        const timeout=setTimeout(()=>{clean();popup.close();reject(new Error('登录超时，请重试。'));},120000);
      });
      this.token=identity.token;this.loginName=identity.login;
      const latest=await this.request('/api/content');this.content=latest.content;
    }catch(error){popup.close();this.token=null;this.loginName='';this.error=error.message;}
    finally{this.busy=false;this.change();}
  }
  logout(){this.token=null;this.loginName='';this.content=null;this.error='';this.change();}
  async publish(conversation,base) {
    if(!this.authenticated)throw new Error('请先登录 GitHub。');
    if(this.busy)throw new Error('上一项操作尚未完成。');
    this.busy=true;this.error='';this.change();
    try{
      const result=await this.request('/api/publish',{method:'POST',body:JSON.stringify({conversation,base})});
      this.pending={...result,live:false};
      if(this.content)this.content={...this.content,conversations:[result.conversation,...this.content.conversations.filter(c=>c.id!==conversation.id)]};
      return result;
    }catch(error){this.error=error.message;throw error;}
    finally{this.busy=false;this.change();}
  }
  async checkPublished() {
    const pending=this.pending;if(!pending||pending.live)return null;
    const response=await fetch(`./data/content.json?published=${Date.now()}`,{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error('暂时无法检查网站状态，请稍后重试。');
    const content=await response.json();
    if(this.pending===pending&&sameConversation(content.conversations?.find(c=>c.id===pending.conversation.id),pending.conversation)){
      pending.live=true;this.change();return content;
    }
    return null;
  }
}
