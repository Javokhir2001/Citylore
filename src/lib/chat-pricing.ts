/** Product credits, not Bedrock tokens. Count Unicode scalar values, not bytes. */
export function unicodeLength(text:string):number {
  const characters=Array.from(text);
  if(characters.some(character=>character.length===1&&character.charCodeAt(0)>=0xd800&&character.charCodeAt(0)<=0xdfff))throw Error('INVALID_INPUT');
  return characters.length;
}
export function quoteChat(question:string,answerLimit:number){
  if(!Number.isSafeInteger(answerLimit)||answerLimit<1||answerLimit>4000)throw Error('INVALID_INPUT');
  const questionCharacters=unicodeLength(question);
  return {questionCharacters,questionCredits:Math.max(1,Math.ceil(questionCharacters/500)),
    maxCredits:Math.max(1,Math.ceil((questionCharacters+answerLimit)/500)),answerLimit};
}
