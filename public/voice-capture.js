/* AudioWorklet: uninterrupted mono capture, independently encoded by the client. */
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Int16Array(16000 * 15)
    this.offset = 0
    this.position = 0
    this.active = true
    this.port.onmessage = ({ data }) => {
      if (data === "pause" || data === "stop") { this.active = false; this.flush(); this.port.postMessage({ stopped: data === "stop" }) }
      if (data === "resume") this.active = true
    }
  }
  flush() {
    if (!this.offset) return
    const samples = this.buffer.slice(0, this.offset)
    this.port.postMessage({ samples }, [samples.buffer])
    this.offset = 0
  }
  process(inputs) {
    const channels = inputs[0]
    if (!this.active || !channels?.length) return true
    const size = channels[0].length
    for (let i = 0; i < size; i++) {
      this.position += 16000
      if (this.position < sampleRate) continue
      this.position -= sampleRate
      let value = 0
      for (const channel of channels) value += channel[i] / channels.length
      value = Math.max(-1, Math.min(1, value))
      this.buffer[this.offset++] = Math.round(value < 0 ? value * 32768 : value * 32767)
      if (this.offset === this.buffer.length) this.flush()
    }
    return true
  }
}
registerProcessor("voice-capture", VoiceCapture)
