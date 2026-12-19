import { tooltipParagraphs } from './tooltipText'

export function runTooltipTextTest(): number {
  console.group('[tooltipText] self-check')
  let pass = 0, fail = 0
  const eq = (a: string[], b: string[], m: string) => { JSON.stringify(a) === JSON.stringify(b) ? pass++ : (fail++, console.error('FAIL:', m, a)) }
  eq(tooltipParagraphs('One line.'), ['One line.'], 'one line stays')
  eq(tooltipParagraphs('Position in the song,\ncounted in bars.'), ['Position in the song, counted in bars.'], 'a break inside a sentence goes')
  eq(tooltipParagraphs('Create your playlist.\nClick to edit.'), ['Create your playlist. Click to edit.'], 'a short text is one paragraph')
  const a = 'Fix notes and hands at the bars you were playing, or change the tempo and key of the lesson.'
  eq(tooltipParagraphs(`${a}\nSave the lesson and you are back here,\nat the same bars.`), [a, 'Save the lesson and you are back here, at the same bars.'], 'a longer one keeps the break after a sentence')
  eq(tooltipParagraphs('• one\n• two'), ['• one', '• two'], 'a list keeps its lines')
  eq(tooltipParagraphs(''), [], 'no text')
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
