export const toolMarkup=`    <button data-add="rect" data-i18n="shell:rectButton"></button><button data-add="roundedRect" data-i18n="shell:roundedRectButton"></button><button data-add="ellipse" data-i18n="shell:ellipseButton"></button>
    <button data-add="line" data-i18n="shell:lineButton"></button><button data-add="arrow" data-i18n="shell:arrowButton"></button>
    <button data-add="text" data-i18n="shell:cardButton"></button><button id="image" data-i18n="shell:imageButton"></button><button data-add="mermaid">Mermaid</button><button data-add="wireloom">Wireloom</button><button data-add="qrcode" data-i18n="shell:qrCode"></button>
    <button id="clipboard" data-i18n-title="shell:paste" data-i18n-aria-label="shell:paste" data-i18n="shell:pasteButton"></button>
    <button data-add="web" data-i18n="shell:webPage"></button><button data-add="link" data-i18n="shell:link"></button>
    <button id="numbering" data-i18n="shell:pin"></button><div id="authoring-tools"></div>
    <span class="spacer"></span><button id="zoom-out" data-i18n-aria-label="shell:zoomOut">−</button>
    <button id="zoom-reset">100%</button><button id="zoom-in" data-i18n-aria-label="shell:zoomIn">＋</button><button id="fit" data-i18n="shell:fitAll"></button>`;
export const sidebarMarkup=`      <section id="series-panel" hidden></section>
      <section><h2 data-i18n="shell:selectionProperties"></h2><div id="selected-label" data-i18n="shell:nothingSelected"></div>
        <small id="properties-empty" hidden data-i18n="editing:noCommonProperties"></small>
        <form id="properties" hidden>
          <label><span data-i18n="shell:startX"></span><input name="x" type="number" step="any"></label><label><span data-i18n="shell:startY"></span><input name="y" type="number" step="any"></label>
          <label hidden><span data-i18n="shell:endX"></span><input name="x2" type="number" step="any" disabled></label><label hidden><span data-i18n="shell:endY"></span><input name="y2" type="number" step="any" disabled></label>
          <label><span data-i18n="shell:width"></span><input name="width" type="number" min="1" step="any"></label><label><span data-i18n="shell:height"></span><input name="height" type="number" min="1" step="any"></label>
          <label hidden><span data-i18n="shell:fill"></span><input name="fill" type="text"></label><label hidden><span data-i18n="shell:line"></span><input name="stroke" type="text"></label>
          <label><span data-i18n="shell:fillTransparency"></span><input name="fillOpacity" type="number" min="0" max="100" step="1"></label>
          <label><span data-i18n="shell:strokeWidth"></span><input name="strokeWidth" type="number" min="0" step="any"></label><label><span data-i18n="shell:fontSize"></span><input name="fontSize" type="number" min="1"></label>
          <label hidden><span data-i18n="shell:widthMode"></span><input name="fixedWidth" type="hidden" value="false"></label>
          <label hidden><span data-i18n="shell:rounding"></span><input name="junctionRounding" type="number" min="0" max="100000" step="any" disabled></label>
          <label hidden><span data-i18n="shell:lineStyle"></span><select name="dash" disabled><option value="solid" data-i18n="shell:solid"></option><option value="dashed" data-i18n="shell:dashed"></option><option value="dotted" data-i18n="shell:dotted"></option></select></label>
          <label hidden><span data-i18n="shell:startMarker"></span><select name="startMarker" disabled><option value="none" data-i18n="shell:none"></option><option value="arrow" data-i18n="shell:arrow"></option><option value="circle" data-i18n="shell:circle"></option><option value="diamond" data-i18n="shell:diamond"></option></select></label>
          <label hidden><span data-i18n="shell:endMarker"></span><select name="endMarker" disabled><option value="none" data-i18n="shell:none"></option><option value="arrow" data-i18n="shell:arrow"></option><option value="circle" data-i18n="shell:circle"></option><option value="diamond" data-i18n="shell:diamond"></option></select></label>
          <label hidden><span data-i18n="shell:cornerRadius"></span><input name="cornerRadius" type="number" min="0" step="any"></label>
          <label hidden><span data-i18n="shell:padding"></span><input name="padding" type="number" min="0" step="any"></label>
          <label hidden><span data-i18n="shell:textFit"></span><select name="textFit" disabled><option value="fixed" hidden data-i18n="shell:fixedText"></option><option value="auto" data-i18n="shell:autoText"></option><option value="shrink" data-i18n="shell:shrinkText"></option></select></label>
          <label hidden><span data-i18n="shell:callout"></span><select name="calloutMode" disabled><option value="none" data-i18n="shell:none"></option><option value="speech" data-i18n="shell:speech"></option><option value="thought" data-i18n="shell:thought"></option><option value="leader" data-i18n="shell:leader"></option></select></label>
          <label class="wide" hidden><span data-i18n="shell:linkDisplay"></span><select name="linkDisplay" hidden><option value="url" data-i18n="shell:urlText"></option><option value="qr" data-i18n="shell:qrCode"></option></select><span class="wayfinder-mode" role="group" data-i18n-aria-label="shell:linkDisplay"><button type="button" data-link-display="url" aria-pressed="true" data-i18n="shell:urlText"></button><button type="button" data-link-display="qr" aria-pressed="false" data-i18n="shell:qrCode"></button></span></label>
          <label hidden><span data-i18n="shell:wayfinderMode"></span><select name="wayfinderMode" hidden><option value="move" data-i18n="shell:move"></option><option value="tour" data-i18n="shell:tour"></option></select><span class="wayfinder-mode" role="group" data-i18n-aria-label="shell:wayfinderMode"><button type="button" data-wayfinder-mode="move" aria-pressed="true" data-i18n="shell:move"></button><button type="button" data-wayfinder-mode="tour" aria-pressed="false" data-i18n="shell:tour"></button></span></label>
          <label hidden><span data-i18n="shell:headSelection"></span><select name="propSelection" hidden><option value="normal" data-i18n="shell:normalSelection"></option><option value="head" data-i18n="shell:headSelection"></option></select><button id="prop-head-selection" type="button" role="switch" data-i18n-aria-label="shell:headSelection" aria-checked="false"><span class="thinking-switch-track" aria-hidden="true"></span><span class="thinking-switch-state">OFF</span></button></label>
          <label hidden><span data-i18n="shell:layout"></span><select name="rulerMode"><option value="free" data-i18n="shell:free"></option><option value="gap" data-i18n="shell:gap"></option><option value="center" data-i18n="shell:center"></option></select></label>
          <label hidden><span data-i18n="shell:rulerMaterial"></span><select name="rulerMaterial"><option value="acrylic" data-i18n="shell:acrylic"></option><option value="bamboo" data-i18n="shell:bamboo"></option><option value="steel" data-i18n="shell:steel"></option></select></label>
          <label hidden><span data-i18n="shell:rulerThickness"></span><select name="rulerThickness"><option value="24">24</option><option value="36">36</option><option value="48">48</option></select></label>
          <label hidden><span data-i18n="shell:clipSize"></span><input name="clipSize" type="number" min="1" max="100000" step="any"></label>
          <label hidden><span data-i18n="shell:sizeMode"></span><select name="clipAutoSize"><option value="false" data-i18n="shell:manualSize"></option><option value="true" data-i18n="shell:autoSize"></option></select></label>
          <label hidden><span data-i18n="shell:clipAnchor"></span><select name="clipAnchor"><option value="top-left" data-i18n="shell:topLeft"></option><option value="top" data-i18n="shell:top"></option><option value="top-right" data-i18n="shell:topRight"></option><option value="right" data-i18n="shell:right"></option><option value="bottom-right" data-i18n="shell:bottomRight"></option><option value="bottom" data-i18n="shell:bottom"></option><option value="bottom-left" data-i18n="shell:bottomLeft"></option><option value="left" data-i18n="shell:left"></option></select></label>
          <label hidden><span data-i18n="shell:clipStyle"></span><select name="clipStyle"><option value="binder" data-i18n="shell:binder"></option><option value="wire" data-i18n="shell:wire"></option></select></label>
          <label hidden><span data-i18n="shell:offsetMode"></span><select name="clipOffsetMode"><option value="fixed" data-i18n="shell:fixedOffset"></option><option value="percent" data-i18n="shell:previousPercent"></option><option value="base-short-side" data-i18n="shell:firstPercent"></option></select></label>
          <label hidden><span data-i18n="shell:clipPercent"></span><input name="clipOffsetPercent" type="number" min="0" step="any"></label>
          <label hidden><span data-i18n="shell:clipOffset"></span><input name="clipOffset" type="number" min="0" step="any"></label>
          <label class="wide"><span data-i18n="shell:text"></span><textarea name="text" rows="3"></textarea></label>
          <button id="card-fit-text" class="wide" type="button" hidden data-i18n="authoring:fit"></button>
          <label class="wide" hidden><span data-i18n="shell:qrText"></span><textarea name="qrText" rows="8" spellcheck="false" disabled></textarea></label>
          <label class="wide" hidden><span data-i18n="shell:wireloomSource"></span><textarea name="wireloomSource" rows="8" spellcheck="false" disabled></textarea></label>
          <label class="wide" hidden><span data-i18n="shell:mermaidSource"></span><textarea name="mermaidSource" rows="8" spellcheck="false" disabled></textarea></label>
          <label class="wide">URL<input name="url" type="url"></label>
        </form>
        <button id="text-measure" type="button" hidden data-i18n="shell:measureText"></button>
        <small id="text-measure-result" role="status" hidden></small>
        <div id="color-controls" hidden></div>
        <div id="reaction-controls" hidden></div>
        <small data-i18n="shell:propertyHint"></small>
        <div class="actions"><button id="front" data-i18n="shell:front"></button><button id="back" data-i18n="shell:back"></button><button id="delete" data-i18n="shell:delete"></button></div>
        <a id="open-url" hidden target="_blank" rel="noopener noreferrer"><span data-i18n="shell:openOriginal"></span></a>
      </section>
      <section><h2><span data-i18n="shell:objectList"></span><span id="count">0</span></h2><div id="object-list"></div></section>
      <section><h2 data-i18n="shell:sharedHistory"></h2><div id="history"></div></section>
      <section><h2 data-i18n="shell:mcpConnection"></h2><p data-i18n="shell:connectionHelp"></p>
        <p id="connection-detail" role="status"></p>
        <form id="connect-form" novalidate><label for="connection-url" data-i18n="shell:connectionUrl"></label><div class="connection-url-row"><input id="connection-url" type="password" autocomplete="off" spellcheck="false" placeholder="http://127.0.0.1:4317/#token=…&amp;port=4317"><button id="connection-show" type="button"></button><button id="connection-clear" type="button"></button></div>
          <small data-i18n="shell:connectionWarning"></small>
          <button type="submit" data-i18n="shell:connect"></button></form>
        <button id="handoff-start" type="button" data-i18n="shell:handoff"></button>
        <div id="handoff-panel" hidden><canvas id="handoff-qr" role="img" data-i18n-aria-label="shell:handoffQr"></canvas><p data-i18n="shell:handoffWarning"></p><button id="handoff-hide" type="button" data-i18n="shell:hideQr"></button></div>
        <small data-i18n="shell:saveReminder"></small>
      </section>`;
