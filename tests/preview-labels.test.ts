import{test}from'node:test';import assert from'node:assert/strict';import{previewTitle,previewFilename}from'../src/preview-labels';import{textPrefix}from'../src/text-prefix';
test('long Japanese and emoji labels fit native and filesystem byte bounds without changing prose',()=>{
 const original='長いカード名🌐'.repeat(1000);const title=previewTitle(original),file=previewFilename(original,'svg');
 assert.ok(Buffer.byteLength(title)<=512);assert.ok(Buffer.byteLength(file)<=204);assert.ok(file.endsWith('.svg'));assert.ok(!title.includes('\uFFFD'));assert.equal(original,'長いカード名🌐'.repeat(1000));
 assert.equal(previewFilename('photo.png','png'),'photo.png');assert.equal(previewFilename('Photo.JPEG','jpg'),'Photo.jpg');assert.equal(previewFilename('../bad/name','png'),'.._bad_name.png');
 assert.equal(textPrefix('a'.repeat(299)+'🌐',300),'a'.repeat(299));assert.equal(textPrefix('a'.repeat(298)+'🌐',300),'a'.repeat(298)+'🌐');
});
