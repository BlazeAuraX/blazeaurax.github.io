# Lector de boletas y facturas (OCR)

Saca los datos de una boleta o factura chilena desde una foto, revisa que cuadren y los deja listos para Excel. Todo ocurre en el navegador: la imagen no se envía a ningún servidor.

1. **Lectura (OCR):** [Tesseract.js](https://github.com/naptha/tesseract.js) reconoce el texto en español. Antes, la imagen se agranda si es chica y se pasa a escala de grises con más contraste.
2. **Extracción:** [`src/boletas.js`](src/boletas.js) busca en el texto la razón social, el RUT, el tipo y el folio, la fecha, los productos, el neto, el IVA y el total. Tolera los errores típicos del OCR: una "O" en lugar de un 0, o "N°" leído como "NI".
3. **Validación:** se revisa que el dígito verificador del RUT sea correcto, que la fecha exista y no sea futura, que los productos sumen el total (o el neto, en facturas), que neto + IVA = total con IVA del 19 % y que el documento no esté ya registrado.
4. **Revisión humana:** cada campo se puede corregir y las validaciones se recalculan al escribir. Un documento con errores no se puede guardar.
5. **Registro:** suma el total gastado y el IVA crédito fiscal (solo facturas) y se descarga como CSV para Excel (separador `;` y tildes correctas).

## Demo

Abre [`demo/index.html`](demo/index.html) con un servidor local (los módulos de JavaScript no cargan desde `file://`):

```powershell
python -m http.server 8000
```

y entra a `http://localhost:8000/13-lector-boletas/demo/`. Prueba los tres ejemplos:

- **Boleta ferretería:** todo cuadra.
- **Factura oficina:** los productos suman el neto y aporta IVA crédito fiscal.
- **Boleta con un error:** los productos suman $10.200 y el total dice $11.200. Además, el OCR suele leer mal un dígito del RUT y la validación del dígito verificador lo detecta.

La primera lectura descarga el motor de OCR y el idioma español (unos pocos MB) desde jsDelivr; después quedan en la caché del navegador.

Las imágenes de ejemplo son ficticias y dicen "DOCUMENTO DE EJEMPLO - SIN VALIDEZ". Se generan con [`herramientas/generar_muestras.py`](herramientas/generar_muestras.py).

## Pruebas y estilo

```powershell
node --test 13-lector-boletas/tests/boletas.test.mjs
npx eslint 13-lector-boletas
```

Las pruebas usan textos como los que entrega el OCR, con espacios irregulares y letras confundidas. Cubren montos, RUT (incluidos los dígitos K y 0), fechas, la extracción de boletas y facturas, el folio mal leído, los errores de suma, RUT, fecha e IVA, los duplicados, el texto ilegible y el CSV. El código está documentado con JSDoc.
