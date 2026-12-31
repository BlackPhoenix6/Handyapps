import sys,json
S,K,N,LAM=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),float(sys.argv[4])
src=open(S+'/nb2.py').read().replace("K,N=int(sys.argv[2]),int(sys.argv[3]);NCH=sys.argv[4] if len(sys.argv)>4 else '0123'","NCH='0123'").replace("K>=0","False")
exec(src)
AL=np.arange(-14,60,2.5);AC=np.arange(-10,10.1,2.);A,C=np.meshgrid(AL,AC,indexing='ij');SH=A.shape
from numpy.linalg import solve
# leicht geglättet, damit 2-px-Raster nichts überspringt
def blur(a):
    b=np.pad(a,((1,1),(1,1),(0,0)),'edge');return (b[1:-1,1:-1]*2+b[:-2,1:-1]+b[2:,1:-1]+b[1:-1,:-2]+b[1:-1,2:])/6
PX={int(k):v for k,v in json.load(open(S+'/pxmm.json')).items()}
def renorm(i):     # Helligkeit auf die Scheibe beziehen, wie in der App
    cx,cy,z=PX[i];a=I[i];b=a[int(max(0,cy-120*z)):int(cy+120*z),int(max(0,cx-120*z)):int(cx+120*z),0];a=a.copy();a[...,0]/=np.percentile(b,90);return a
I={i:blur(renorm(i)) for i in I}
def feat(v): v=v.reshape(*v.shape[:-3],-1);return v
def sampn(i,x,y,a):
    z=PX[i][2]/1.7;ch=I[i];x=np.asarray(x,float);y=np.asarray(y,float);ux,uy=np.cos(a)*z,np.sin(a)*z
    X=x[...,None,None]+A*ux-C*uy;Y=y[...,None,None]+A*uy+C*ux
    return feat(ch[np.clip(np.rint(Y),0,ch.shape[0]-1).astype(int),np.clip(np.rint(X),0,ch.shape[1]-1).astype(int)])
def train(ids,rounds=2):
    Xp=[];Xn=[]
    for i in ids:
        x,y,a=P[i];ux,uy=np.cos(a),np.sin(a)
        for j in range(10): Xp.append(sampn(i,[x+rng.normal(0,.8)],[y+rng.normal(0,.8)],a+rng.normal(0,.03))[0])
        for s in list(range(-24,-3,3))+list(range(4,40,3)):
            for t in(-3,0,3): Xn.append(sampn(i,[x+s*ux-t*uy],[y+s*uy+t*ux],a+rng.normal(0,.06))[0])
        for j in range(50):
            t=rng.uniform(0,2*np.pi);r=rng.uniform(5,26);Xn.append(sampn(i,[x+r*np.cos(t)],[y+r*np.sin(t)],a+rng.normal(0,.12))[0])
        for j in range(25): Xn.append(sampn(i,[rng.uniform(60,640)],[rng.uniform(130,700)],a+rng.normal(0,.2))[0])
    Xp=np.array(Xp,np.float64);
    for r in range(rounds):
        Q=np.array(Xn,np.float64);mp,mn=Xp.mean(0),Q.mean(0);cv=.5*np.cov(Xp.T)+.5*np.cov(Q.T);w=solve(cv+LAM*np.eye(len(mp)),mp-mn);b=-w@(mp+mn)/2
        sd=(Xp@w+b).std()+1e-9;w/=sd;b/=sd
        if r<rounds-1:
            for i in ids:     # schwere Gegenbeispiele nachlernen
                for q in grid2(i,(w,b),P[i][0],P[i][1],P[i][2],26,3,(-.15,0,.15),8):
                    if np.hypot(q[1]-P[i][0],q[2]-P[i][1])>5: Xn+= [sampn(i,[q[1]],[q[2]],q[3])[0]]*3
    return w.astype(np.float32),float(b)
def grid2(i,m,x0,y0,a0,rad,step,da,top=4):
    g=np.arange(-rad,rad+.1,step);X,Y=np.meshgrid(x0+g,y0+g);o=[]
    for d in da:
        s=sampn(i,X,Y,a0+d)@m[0]+m[1]
        for k in np.argsort(s.ravel())[-top:]: o.append((float(s.ravel()[k]),float(X.ravel()[k]),float(Y.ravel()[k]),a0+d))
    return sorted(o,reverse=True)
if __name__=='__main__' and K>=0:
    out=[];F=lambda i:ids.index(i)//9
    for f in range(6)[K::N]:
        m=train([k for k in ids if F(k)!=f])
        for i in ids:
            if F(i)!=f: continue
            t=R.get(i,{}).get('tip');rec=dict(i=i,true=T[i][:2],old=t)
            if t:
                a=np.arctan2(R[i]['tail'][1]-t[1],R[i]['tail'][0]-t[0]);b=grid2(i,m,t[0],t[1],a,24,3,(-.14,0,.14));rec['near']=max(grid2(i,m,q[1],q[2],q[3],3,1,(-.07,0,.07))[0] for q in b[:4])
            out.append(rec)
    json.dump(out,open(f'{S}/nb2_lda{sys.argv[4]}_{K}.json','w'))
