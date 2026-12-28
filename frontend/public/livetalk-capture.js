// Converts the actual AudioContext rate to 16 kHz using a weighted box
// average, retaining fractional timing across render quanta.
class PCM16Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio=sampleRate/16000;this.remaining=this.ratio;this.sum=0;
    this.frame=new ArrayBuffer(640);this.view=new DataView(this.frame);this.index=0;this.squares=0;
  }
  process(inputs,outputs) {
    const channel=inputs[0]?.[0];
    for(const out of outputs[0]||[]) out.fill(0); // never monitor mic through local speakers
    if(!channel) return true;
    for (const value of channel) {
      let left=1;
      while(left>1e-9) {
        const portion=Math.min(left,this.remaining);
        this.sum+=value*portion;this.remaining-=portion;left-=portion;
        if(this.remaining<=1e-9) {
          const sample=Math.max(-1,Math.min(1,this.sum/this.ratio));
          this.view.setInt16(this.index*2,Math.round(sample*(sample<0?32768:32767)),true);
          this.squares+=sample*sample;this.index++;this.sum=0;this.remaining=this.ratio;
          if(this.index===320) {
            this.port.postMessage({pcm:this.frame,level:Math.sqrt(this.squares/320)},[this.frame]);
            this.frame=new ArrayBuffer(640);this.view=new DataView(this.frame);this.index=0;this.squares=0;
          }
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm16-capture',PCM16Capture);
