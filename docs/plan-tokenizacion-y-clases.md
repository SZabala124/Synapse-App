# Modelo de Sybits y marketplace de clases de Synapse

Este documento resume el modelo conversado para una próxima evolución de Synapse. Las cantidades recomendadas para los paquetes están propuestas para análisis; las reglas indicadas como definidas reflejan las decisiones expresadas por el propietario del producto. El cambio no se ha implementado todavía.

## 1. Modelo general

- Reemplazar las suscripciones mensuales, bimensuales y trimestrales de Materiales Pro por compras no recurrentes de paquetes de **Sybits**.
- Los usuarios pueden comprar paquetes diferentes, incluso en un periodo corto, y se suman los Sybits y los usos de seguimiento que otorgue cada compra.
- Los Sybits no vencen por tiempo. El usuario conserva su saldo hasta gastarlo y decide cómo usarlo.
- Cada material Pro cuesta **15 Sybits**. El pago desbloquea ese material permanentemente, hasta que el administrador haga el reset trimestral.
- El seguimiento de materias usa un saldo acumulable de usos. El usuario gasta un uso por cada materia que añade al seguimiento; los usos sin gastar se conservan y pueden utilizarse en trimestres futuros.
- Las clases se venden como reservas individuales de sesiones concretas. El usuario busca la clase, elige fecha y cupo y paga antes de asistir; no compra tickets ni una billetera de horas.

## 2. Paquetes de compra recomendados

Se recomienda presentarlos como **paquetes acumulables**, no como niveles exclusivos o suscripciones activas. El usuario no pierde un paquete anterior al comprar otro.

| Paquete | Precio | Sybits incluidos | Usos de seguimiento que añade al saldo |
|---|---:|---:|---:|
| Gratis | $0 | 15 | 2 |
| Basic | $1,50 | 60 | 4 |
| Pro | $3 | 180 | 7 |
| Premium | $5 | 375 | 15 |
| Excellence | $7 | 600 | 25 |
| Master | $20 | 1.800 | 50 |

Esta propuesta elimina Master Plus y añade Master. Los Sybits para Excellence y los paquetes grandes se ajustaron a múltiplos de 15 para que el saldo alcance un número entero de materiales. En estos valores, Excellence ofrece 40 materiales, y Master ofrece 120.

Las cantidades de seguimiento de la tabla son las definidas por el usuario. Las cantidades de Sybits —excepto los valores originales de Gratis, Basic, Pro y Premium— son una recomendación de ajuste, no una aprobación final. La propuesta busca mejorar progresivamente el valor de los paquetes mayores y evitar sobrantes que no alcancen para otro material. Se entiende que cada compra añade usos al saldo acumulado; todavía falta decidir si Gratis vuelve a otorgar 2 usos en cada trimestre o si esos 2 son el saldo inicial de la cuenta.

### Cómo se acumulan

Ejemplo de Sybits: una cuenta Gratis empieza con 15. Al comprar Basic (+60), queda con 75; al comprar Pro (+180), queda con 255.

Ejemplo de seguimiento: Gratis aporta 2 usos. Comprar Pro añade 7, para un total de 9; gastar 5 en seguir materias deja 4. Comprar Basic añade 4 al saldo restante, para un total de 8. Si termina el trimestre con usos sin gastar, los conserva para trimestres futuros.

Los Sybits y los usos de seguimiento son saldos distintos: comprar un material consume Sybits; añadir una materia al seguimiento consume un uso. Ninguno de esos saldos comprados vence por tiempo.

## 3. Límites de materias y materiales visibles

Todos los usuarios salvo el administrador estarán limitados a tener un máximo de **8 materias en seguimiento durante cada trimestre**. Solo el administrador podrá ver todas las materias/materiales. El saldo de usos puede superar 8 porque se conserva entre trimestres; los usos permiten iniciar el seguimiento de materias en trimestres futuros.

### Funcionamiento

El límite de 8 se aplica a las materias que el usuario puede tener en seguimiento en un trimestre. Cada materia que añade consume un uso de su saldo acumulado. Al comenzar un trimestre, se cierra o archiva el seguimiento del periodo anterior y el usuario puede gastar usos disponibles para elegir hasta 8 materias del nuevo trimestre. Los usos no gastados pasan al siguiente trimestre; los ya gastados no se reembolsan al cerrarse el trimestre.

Así, los paquetes de 15, 25 o 50 usos tienen valor durante varios trimestres, sin permitir que un usuario tenga más de 8 materias en seguimiento a la vez. El administrador queda exento del límite.

El reset trimestral del seguimiento debe archivar las materias del periodo anterior, pero no borrar el saldo de usos sin gastar. El reset de desbloqueos de Materiales Pro es una regla separada y se detalla abajo.

## 4. Materiales Pro y Sybits

- Precio uniforme propuesto: 15 Sybits por material Pro.
- Antes de confirmar el gasto, la interfaz debe mostrar el nombre del material y el saldo que quedará.
- El desbloqueo se registra por usuario y material para evitar un segundo cobro durante el mismo trimestre.
- El administrador puede ejecutar el reset trimestral definido para los materiales.
- Los materiales gratuitos no consumen Sybits.

El reset trimestral elimina las marcas de desbloqueo para el nuevo periodo. El usuario conserva sus Sybits sin vencimiento, pero tendrá que gastar 15 Sybits para volver a desbloquear un material en el nuevo trimestre. Así se mantiene la diferencia entre el saldo de Sybits, que no caduca, y el acceso Pro del trimestre, que puede reiniciarse por el admin.

## 5. Marketplace de clases

Estudiantes o profesores que ofrezcan tutorías podrán publicar sesiones disponibles. Un alumno busca el tema y la sesión que le interesa y paga esa reserva concreta antes de asistir.

Cada publicación debería mostrar:

- contenido, materia y nivel;
- modalidad presencial u online;
- duración, fecha y hora;
- precio por alumno;
- formato individual o grupal;
- cupos totales y disponibles;
- requisitos, política de cancelación y, si corresponde, mínimo de participantes.

En las sesiones grupales, cada alumno paga el precio por persona y reserva un cupo. El cobro total de la sesión depende del número de alumnos, pero el profesor define el precio individual.

### Duraciones y precios

Duraciones permitidas:

- 30 minutos
- 45 minutos
- 1 hora
- 1 hora y 30 minutos
- 2 horas
- 3 horas

Precios que el profesor puede seleccionar para su clase:

- $5, $7, $10, $12, $15, $20, $30 o $50

La duración y el precio se eligen por separado de la lista permitida; por ejemplo, un profesor puede ofrecer una clase de 30 minutos a $10 o una de 2 horas a $15. El usuario decide si esa oferta le conviene tras ver el contenido, el precio, la duración y el horario.

## 6. Comisión y liquidación

La comisión propuesta para Synapse es **5% de cada clase completada**. El resto, 95%, corresponde al profesor, antes de costos de transferencia.

Ejemplos:

| Precio por alumno | Comisión Synapse (5%) | Parte del profesor (95%) |
|---:|---:|---:|
| $5 | $0,25 | $4,75 |
| $10 | $0,50 | $9,50 |
| $20 | $1,00 | $19,00 |
| $50 | $2,50 | $47,50 |

Flujo recomendado:

1. El alumno paga la sesión y se confirma su cupo.
2. El pago queda asociado a la reserva hasta que la clase ocurra.
3. Alumno y profesor confirman la asistencia al terminar.
4. El administrador ve la clase y su estado de asistencia.
5. Si no hay disputa, la sesión pasa a “lista para liquidar”.
6. Synapse paga al profesor y registra el 5% retenido como comisión.
7. Si las confirmaciones difieren, se retiene la liquidación de esa sesión hasta que el administrador revise el caso.

Las tarifas bancarias exactas deben confirmarse con BBVA Provincial para la modalidad y tipo de cuenta de Synapse. El tarifario publicado distingue P2P, Persona a Comercio y Comercio a Persona; no se debe usar automáticamente una tarifa de comercio para un pago móvil cotidiano entre personas.

## 7. Recomendación para cancelaciones, ausencias y disputas

Publicar una política corta antes del pago y aplicarla igual para todos:

- **Cancelación del profesor:** reembolso completo o reprogramación elegida por el alumno.
- **Cancelación del alumno con suficiente anticipación:** reembolso completo o saldo reembolsable, según el método de pago.
- **Cancelación tardía o ausencia del alumno:** el profesor puede recibir el pago si la sesión estaba reservada y disponible; dejar esta condición visible al comprar.
- **Ausencia o cancelación del profesor:** no liquidar su pago; ofrecer reembolso o reprogramación.
- **Clase grupal bajo el mínimo publicado:** cancelar antes de la hora límite y ofrecer reembolso o reprogramación a cada participante.
- **Disputa de asistencia o calidad/realización:** congelar solo esa liquidación, guardar el historial de confirmaciones y permitir que el admin revise evidencia y resuelva.

Para el lanzamiento, recomiendo que Synapse no prometa arbitrar la calidad académica del servicio, pero sí gestione con claridad pagos, horarios, asistencia, cancelaciones y reembolsos por clases no realizadas. Definir un plazo de cancelación concreto —por ejemplo, 12 o 24 horas antes— y probarlo con los primeros profesores.

## 8. Registro e ingresos

El sistema debe guardar un historial auditable de:

- compras de paquetes, precio pagado, Sybits añadidos y método/referencia de pago;
- saldo Sybits y cada consumo de 15 Sybits por material;
- usos de seguimiento añadidos por paquete, gastados, disponibles y los trimestres en que se consumen;
- unlock de material por usuario, fecha y periodo trimestral;
- publicaciones de clases, cupos, reservas, pagos, asistencia y cancelaciones;
- comisión de Synapse, monto adeudado al profesor, liquidaciones y cargos bancarios.

El propietario considera que el cobro de los Sybits es ingreso recibido al vender el paquete y que el usuario es responsable de gastarlos cuando quiera. La interfaz puede reflejar ese saldo sin vencimiento. Para contabilidad e impuestos, conviene confirmar con un profesional cómo registrar los saldos todavía no consumidos; eso no altera la regla de producto de que los Sybits no expiran.

## 9. Escenario económico ilustrativo

El escenario conversado para 100 estudiantes y 50 clases suponía compras de Sybits por un promedio de $3 por estudiante y un promedio de 2 alumnos por clase a $10 cada uno:

- Venta de paquetes Sybits: $300.
- Cobros de clases: $1.000.
- Comisión Synapse al 5%: $50.
- Ingreso bruto de Synapse según el supuesto de reconocer la venta de Sybits al cobrarlos: aproximadamente **$350**.
- Parte de profesores antes de comisiones bancarias: $950.

Es una estimación hipotética, no un pronóstico. No descuenta pagos bancarios, costos operativos, reembolsos, impuestos ni tiempo de administración.

## 10. Cambio esperado en la página

- Cambiar “tokens/créditos” a **Sybits** en etiquetas, saldo, historial y pagos.
- Reemplazar la vista de suscripción por paquetes acumulables con precio, Sybits y usos de seguimiento que aporta cada compra.
- Mostrar saldo Sybits sin fecha de vencimiento y confirmar cuánto queda antes de gastar 15 Sybits.
- Mostrar el saldo acumulado de usos de seguimiento por separado del límite de 8 materias del trimestre actual.
- Aplicar el máximo de 8 materias en seguimiento por trimestre para usuarios y acceso completo para admin.
- Añadir catálogo, búsqueda y filtros de clases; calendario/cupos y publicación de sesiones para tutores.
- Permitir pagar la sesión concreta y reservar el cupo.
- Añadir confirmación de asistencia, panel administrativo de revisión y flujo de liquidación al profesor.

La implementación deberá separar el saldo de Sybits, el saldo acumulado de usos de seguimiento, el límite trimestral de 8 materias, los desbloqueos de materiales y los pagos de clases. Así los reinicios de trimestre pueden archivar el seguimiento y limpiar desbloqueos Pro sin borrar Sybits ni usos de seguimiento que el usuario conserva para periodos futuros.
