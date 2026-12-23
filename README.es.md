<div align="center">

# LOWPASS

**Pilota un jet muy bajo y muy rápido por un cañón que no se acaba nunca.**
Esquiva rocas que caen, cuélate por puentes y presas, roza el agua. Cuanto más cerca pases, más puntos.

[English](README.md)

<a href="docs/trailer.mp4"><img src="docs/trailer.webp" alt="Partida: un jet bajo un puente, por un túnel de roca, entre agujas de piedra, puertas en la selva, paredes de lava, cerezos y una noche con aurora" width="800"></a>

<a href="https://joeldin.github.io/lowpass/"><img src="https://img.shields.io/badge/▶%20Juega%20en%20el%20navegador-ff5b1f?style=for-the-badge&labelColor=121a21" alt="Juega en el navegador" height="46"></a>

</div>

## Descargar

| | |
|---|---|
| **Windows** | [Instalador](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-windows-setup.exe) · [Portable, sin instalar](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-windows-portable.exe) |
| **macOS** | [Apple Silicon](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-macos-arm64.dmg) · [Intel](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-macos-x64.dmg) |
| **Linux** | [AppImage](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-linux.AppImage) · [.deb](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-linux.deb) · [.rpm](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-linux.rpm) |

Funciona sin conexión. No está firmado con un certificado de pago, así que la primera vez el sistema preguntará:

- **Windows**: «Windows protegió su PC» → *Más información* → *Ejecutar de todas formas*.
- **macOS**: ábrelo una vez y luego ve a *Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente*.
- **Linux (AppImage)**: `chmod +x LOWPASS-linux.AppImage && ./LOWPASS-linux.AppImage`. Si Ubuntu 24.04 o posterior bloquea el sandbox, usa el `.deb`.

## Cómo se juega

El mando apunta el morro: cruza el cañón con un giro cerrado o lánzate en picado y cambia altura por velocidad. Si lo
sueltas, el avión vuelve solo a seguir el río. Si te lanzas contra el agua, se endereza y la roza en vez de estrellarse.

- **Cerca es mejor.** Pasar rozando sube el multiplicador hasta ×12 y recarga el turbo.
- **Bajo es mejor.** Por encima del borde del cañón te ve el radar, y luego llega el misil.
- **Las rocas avisan.** Polvo en la pared y un anillo de luz donde van a caer. Siempre hay un hueco.
- **El tonel** te lanza hacia un lado y te libra de rocas y misiles.

| Modo | |
|---|---|
| **Infinito** | Hasta donde llegues. Cada vez más rápido. |
| **Contrarreloj** | Cada puerta te da segundos. El centro da más. |
| **Avalancha** | Las montañas se vienen abajo y tienes un solo punto de casco. |
| **Cañón del día** | Un cañón al día, el mismo para todo el mundo. |
| **Zen** | Sin daños, sin reloj, sin radar. |

<img src="docs/biomes.jpg" alt="Seis de los siete paisajes" width="800">

Ocho aviones con nombre de viento, cada uno con su manejo y sus pinturas. Dos son tuyos desde el principio; el resto
se gana con puntos, distancia o monedas.

<img src="docs/jets.jpg" alt="Los ocho aviones" width="800">

## Controles

| | Teclado | Ratón | Mando |
|---|---|---|---|
| Dirigir | <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> o flechas | mover | stick izquierdo |
| Turbo | <kbd>Espacio</kbd> o <kbd>Mayús</kbd> | botón izquierdo | <kbd>A</kbd> o gatillo derecho |
| Tonel | <kbd>Q</kbd> <kbd>E</kbd>, o doble toque a un lado | botón derecho | LB / RB |
| Cámara | <kbd>C</kbd> | | <kbd>Y</kbd> |
| Reiniciar · Pausa · Sonido · Pantalla completa | <kbd>R</kbd> · <kbd>Esc</kbd> · <kbd>M</kbd> · <kbd>F</kbd> | | Start |

En el móvil hay controles táctiles: ponlo de lado y la imagen te sigue, aunque tengas el giro automático apagado.

## Desde el código

Necesitas [Node.js](https://nodejs.org) 22 o posterior.

```bash
git clone https://github.com/JoelDin/lowpass.git
cd lowpass
npm install
npm run dev      # en el navegador
npm start        # como aplicación de escritorio
```

No hay archivos de recursos: montañas, aviones, texturas, sonidos, música y hasta la tipografía se generan con código.

Licencia [MIT](LICENSE).
