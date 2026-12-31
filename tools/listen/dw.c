#include <string.h>
/* x,y: [B][T][K][H]; w: [n][H]; y[t][k] = sum_i w[i]*x[t-dt[i]][k+dk[i]] */
void fwd(const float*restrict x,const float*restrict w,float*restrict y,long B,long T,long K,long H,long n,const long*dt,const long*dk){
  memset(y,0,sizeof(float)*B*T*K*H);
  for(long b=0;b<B;b++)for(long t=0;t<T;t++)for(long i=0;i<n;i++){long s=t-dt[i];if(s<0)continue;long d=dk[i],a=d<0?-d:0,z=d>0?K-d:K;const float*restrict W=w+i*H;
    for(long k=a;k<z;k++){float*restrict Y=y+((b*T+t)*K+k)*H;const float*restrict X=x+((b*T+s)*K+k+d)*H;for(long h=0;h<H;h++)Y[h]+=W[h]*X[h];}}
}
void bwd(const float*restrict x,const float*restrict w,const float*restrict g,float*restrict gx,float*restrict gw,long B,long T,long K,long H,long n,const long*dt,const long*dk){
  memset(gx,0,sizeof(float)*B*T*K*H);memset(gw,0,sizeof(float)*n*H);
  for(long b=0;b<B;b++)for(long t=0;t<T;t++)for(long i=0;i<n;i++){long s=t-dt[i];if(s<0)continue;long d=dk[i],a=d<0?-d:0,z=d>0?K-d:K;const float*restrict W=w+i*H;float*restrict GW=gw+i*H;
    for(long k=a;k<z;k++){const float*restrict G=g+((b*T+t)*K+k)*H;const float*restrict X=x+((b*T+s)*K+k+d)*H;float*restrict GX=gx+((b*T+s)*K+k+d)*H;for(long h=0;h<H;h++){GX[h]+=W[h]*G[h];GW[h]+=G[h]*X[h];}}}
}
void gat(const float*restrict x,float*restrict y,long N,long S,long C,long n,const long*idx){for(long t=0;t<N;t++)for(long i=0;i<n;i++){float*Y=y+(t*n+i)*C;if(idx[i]<S)memcpy(Y,x+(t*S+idx[i])*C,sizeof(float)*C);else memset(Y,0,sizeof(float)*C);}}
void gatb(const float*restrict g,float*restrict gx,long N,long S,long C,long n,const long*idx){memset(gx,0,sizeof(float)*N*S*C);for(long t=0;t<N;t++)for(long i=0;i<n;i++)if(idx[i]<S){const float*restrict G=g+(t*n+i)*C;float*restrict X=gx+(t*S+idx[i])*C;for(long c=0;c<C;c++)X[c]+=G[c];}}
