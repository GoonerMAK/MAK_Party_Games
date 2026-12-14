export function speak(text: string): void {
  const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return
  synth.cancel()
  synth.speak(new SpeechSynthesisUtterance(text))
}
