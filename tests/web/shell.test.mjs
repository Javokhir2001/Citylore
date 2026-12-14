import test from 'node:test';
import assert from 'node:assert/strict';
const base=process.env.APP_BASE_URL;
assert.ok(base,'APP_BASE_URL must explicitly identify a disposable preview');
for (const [path,title,state] of [
  ['/','A different way to meet a city.','Application preview'],
  ['/map','Your next discovery starts here.','Map connection pending'],
  ['/chat','Every place has a story.','Storytelling is not connected'],
  ['/profile','Your CityLore.','No account connected'],
  ['/login','Let the city in.','Sign-in is not connected'],
]) {
  test(`preview ${path} renders its heading and honest connection state`,async()=>{
    const response=await fetch(new URL(path,base));
    assert.equal(response.status,200);
    const html=await response.text();
    assert.equal(html.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1],title);
    if (path === '/') assert.ok(html.includes(state));
    else assert.equal(html.match(/<h2[^>]*>(.*?)<\/h2>/s)?.[1],state);
    assert.match(html,/<main[\s>]/);
    const navigation=html.match(/<nav\b[^>]*aria-label="Main navigation"[^>]*>(.*?)<\/nav>/s)?.[1];
    assert.ok(navigation,'Main navigation must be rendered semantically');
    for (const route of ['/map','/chat','/profile']) assert.ok(navigation.includes(`href="${route}"`));
    if (path === '/chat') assert.match(html,/<fieldset\b[^>]*\bdisabled(?:[\s=>])/);
  });
}
