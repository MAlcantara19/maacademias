// Letra maior / contraste alto escolhidos no aparelho: aplicado antes de desenhar a tela (sem piscar)
export const SCRIPT_ACESSIBILIDADE = `try{var d=document.documentElement,l=localStorage;var a=l.getItem("ma_letra");if(a)d.dataset.letra=a;if(l.getItem("ma_contraste")==="alto")d.dataset.contraste="alto";}catch(e){}`;
