import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

/** Del 1 de diciembre de 2026 al 6 de enero de 2027 (hora de Colombia, UTC-5). */
export function esTemporadaNavidad(ahora: Date = new Date()): boolean {
  const hoy = new Date(ahora.getTime() - 5 * 3600e3).toISOString().slice(0, 10);
  return hoy >= '2026-12-01' && hoy <= '2027-01-06';
}

/**
 * Saludo de Navidad y Año Nuevo de CycloNet al abrir la app del celular.
 * En la web lo muestra public/navidad/saludo-navidad.js (el mismo de todas las
 * apps del ecosistema), por eso aquí solo aparece en Android y iOS.
 */
export function SaludoNavidad() {
  const [visible, setVisible] = useState(Platform.OS !== 'web' && esTemporadaNavidad());
  const { width, height } = useWindowDimensions();
  const entrada = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) Animated.spring(entrada, { toValue: 1, useNativeDriver: true, friction: 7 }).start();
  }, [visible, entrada]);

  if (!visible) return null;
  const cerrar = () => setVisible(false);
  const ancho = Math.min(width * 0.92, 520, height * 0.88 * 0.8);

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={cerrar}>
      <View style={styles.fondo}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cerrar} accessible={false} />
        <Animated.View
          style={[
            styles.tarjeta,
            { width: ancho, height: ancho * 1.25, opacity: entrada, transform: [{ scale: entrada.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] },
          ]}
        >
          <Image
            source={require('../../assets/saludo-navidad.jpg')}
            style={styles.imagen}
            accessibilityLabel="Feliz Navidad y próspero Año Nuevo. Gracias por crecer con nosotros. CycloNet."
          />
          <Pressable style={styles.cerrar} onPress={cerrar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar">
            <Text style={styles.x}>✕</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(2,10,30,0.78)' },
  tarjeta: { borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,214,120,0.45)', backgroundColor: '#06204a' },
  imagen: { width: '100%', height: '100%' },
  cerrar: {
    position: 'absolute', top: 6, right: 6, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(4,18,43,0.78)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.75)',
  },
  x: { color: '#fff', fontSize: 15, lineHeight: 18, fontWeight: '700' },
});
