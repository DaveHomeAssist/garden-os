const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4};
export const L=h=>{const r=(h>>16)&255,g=(h>>8)&255,b=h&255;return 0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b)};
export const CR=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
const grass={spring:0x76a046,summer:0x5f9038,fall:0x8f8a46,winter:0x8a8a70};
const shirts={old:0x7f9a62,sun:0xd59046,denim:0x5d7894,c1:0x70301f,c2:0x6e3222,c3:0x733424,c4:0x7a3a2a,c5:0x6b3a2a, c6:0x2f4a66, c7:0x5a2e3a,c8:0x7c3525};
for(const[k,v] of Object.entries(shirts)) console.log(k,v.toString(16),Object.entries(grass).map(([g,h])=>g+':'+CR(v,h).toFixed(2)).join(' '), 'L',L(v).toFixed(4));
