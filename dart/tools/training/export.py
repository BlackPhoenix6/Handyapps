import sys
FOLD=int(sys.argv[2]);S=sys.argv[1];sys.argv=[sys.argv[0],S,'-1','1','0.03']
exec(open(S+'/lda.py').read())
import base64
F=lambda i:ids.index(i)//9
m=train([k for k in ids if FOLD<0 or F(k)!=FOLD]);w=m[0];sc=float(np.abs(w).max()/32000);q=np.round(w/sc).astype('<i2')
json.dump(dict(na=len(AL),nc=len(AC),scale=sc,bias=m[1],w=base64.b64encode(q.tobytes()).decode(),ids=ids,test=[i for i in ids if FOLD<0 or F(i)==FOLD]),open(f'{S}/barrel_{FOLD}.json','w'))
if FOLD<0:
    pm=[];Lp=[]
    for i in ids: 
        r=R.get(i,{});
        if r.get('tail'): Lp.append(np.hypot(r['tail'][0]-r['tip'][0],r['tail'][1]-r['tip'][1]))
    print('L median',np.median(Lp),'n',len(ids),SH)
