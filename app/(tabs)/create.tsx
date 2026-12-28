import { View, TouchableOpacity, StyleSheet, ScrollView, Modal, FlatList, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { useState, useEffect, useMemo, useRef } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api } from '../../src/services/api';
import { alertDialog } from '../../src/services/dialog';
import { useTheme } from '../../src/context/ThemeProvider';
import { Text, Card, PressableCard, Button, Input, IconChip, SectionLabel, spacing, radius, typography } from '../../src/components/ui';
import { availableHours, hourLabel, serviceIso, upcomingDays } from '../../src/utils/serviceDate';
import { RouteMapView, RoutePoint } from '../../src/components/RouteMapView';
import { headerTop } from '../../src/web/nav';
import { routesApi, PACKAGE_OPTIONS, PackageSize } from '../../src/services/routes';

type IoniconName = keyof typeof Ionicons.glyphMap;

interface Category {
  id: string;
  name: string;
  slug?: string;
  parent?: { name: string; slug: string } | null;
  // Si la categoria implica trayecto (origen -> destino, ej. domicilios): se
  // muestran los campos de recogida/entrega + mapa de ruta.
  requiresRoute?: boolean;
  // Mantenimiento: se elige el equipo (catálogo de Magenta, donde el técnico
  // hace el trabajo con la plantilla de ese equipo).
  requiresEquipment?: boolean;
  // Equipos de Magenta que aplican a la subcategoría (vacío = todos).
  equipmentTypeKeys?: string[];
}

interface EquipmentType {
  key: string;
  name: string;
}

/** Ícono por tipo de equipo (las claves son las de Magenta). */
function equipmentIcon(key: string): IoniconName {
  const map: Record<string, IoniconName> = {
    'aire-acondicionado': 'snow',
    ascensor: 'business',
    'puerta-electrica': 'enter',
    'bomba-agua': 'water',
    'compresor-aire': 'speedometer',
    cctv: 'videocam',
    computador: 'desktop',
    vehiculo: 'car',
  };
  return map[key] ?? 'construct';
}

/** Icono representativo segun el nombre de la categoria/grupo */
function catIcon(name?: string): IoniconName {
  const n = (name || '').toLowerCase();
  if (n.includes('comida') || n.includes('delivery')) return 'fast-food';
  if (n.includes('mercado')) return 'cart';
  if (n.includes('mensaj') || n.includes('paquet')) return 'cube';
  if (n.includes('mudanz')) return 'car';
  if (n.includes('compra') || n.includes('mandad')) return 'bag-handle';
  if (n.includes('farmac') || n.includes('medic')) return 'medkit';
  if (n.includes('domicil')) return 'bicycle';
  if (n.includes('aire') || n.includes('refrig')) return 'snow';
  if (n.includes('ascensor') || n.includes('puerta')) return 'business';
  if (n.includes('bomba') || n.includes('compresor')) return 'water';
  if (n.includes('computador') || n.includes('cámara')) return 'desktop';
  if (n.includes('vehícul')) return 'car';
  if (n.includes('manten') || n.includes('repar')) return 'construct';
  return 'pricetag';
}

export default function CreateRequestScreen() {
  const { theme } = useTheme();
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [loading, setLoading] = useState(false);
  // "Volver a contratar": se envía primero solo a quien hizo ese contrato
  const { rehire } = useLocalSearchParams<{ rehire?: string }>();
  const [invited, setInvited] = useState<{ id: string; name: string } | null>(null);

  // ─── Trayecto (solo para categorias con requiresRoute) ─────────────────────
  const [destAddress, setDestAddress] = useState('');
  const [destCoords, setDestCoords] = useState<RoutePoint | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeFailed, setGeocodeFailed] = useState(false);
  const geocodeTimer = useRef<any>(null);
  const [originCoords, setOriginCoords] = useState<RoutePoint | null>(null);
  // Dirección escrita de la recogida al repetir un trabajo (con GPS no hay)
  const [originAddress, setOriginAddress] = useState('');
  const [gettingLocation, setGettingLocation] = useState(false);
  const [packageSize, setPackageSize] = useState<PackageSize>('SMALL');
  // ─── Fecha del servicio (opcional): llega a la agenda del técnico en Magenta ──
  const [serviceDay, setServiceDay] = useState('');
  const [serviceHour, setServiceHour] = useState<number | null>(null);
  const days = useMemo(() => upcomingDays(14), []);
  const hours = useMemo(() => (serviceDay ? availableHours(serviceDay) : []), [serviceDay]);
  const pickDay = (key: string) => {
    setServiceDay(key);
    if (!key) return setServiceHour(null);
    const opts = availableHours(key);
    setServiceHour(opts.includes(9) ? 9 : opts[0] ?? null);
  };

  // ─── Equipo (solo categorias de mantenimiento) ─────────────────────────────
  const [equipmentTypes, setEquipmentTypes] = useState<EquipmentType[]>([]);
  const [equipmentKey, setEquipmentKey] = useState('');
  const [equipmentBrand, setEquipmentBrand] = useState('');
  const [equipmentModel, setEquipmentModel] = useState('');
  const [equipmentLocation, setEquipmentLocation] = useState('');
  // Domiciliarios con una ruta publicada que pasa por la recogida y la entrega
  const [routeCoverage, setRouteCoverage] = useState(0);

  useEffect(() => {
    api.get('/categories/leaves').then(setCategories).catch(() => {});
  }, []);

  // Copia los datos del trabajo anterior; todo se puede cambiar antes de enviar
  useEffect(() => {
    if (!rehire) return;
    let cancelled = false;
    api.get<any>(`/contracts/${rehire}`).then((c) => {
      if (cancelled) return;
      const r = c.request;
      setInvited({ id: c.providerId, name: c.proposal?.provider?.displayName || 'el ofertante' });
      setSelectedCategory(r.categoryId);
      setTitle(r.title);
      setDescription(r.description);
      setBudgetMin('');
      setBudgetMax(String(c.agreedPrice ?? ''));
      setIsUrgent(false);
      setServiceDay(''); setServiceHour(null);
      setDestAddress(r.address || '');
      setDestCoords(r.latitude != null && r.longitude != null ? { lat: r.latitude, lng: r.longitude } : null);
      setOriginCoords(r.originLatitude != null && r.originLongitude != null ? { lat: r.originLatitude, lng: r.originLongitude } : null);
      setOriginAddress(r.originAddress || '');
      setGeocodeFailed(false);
      setPackageSize(r.packageSize || 'SMALL');
      setEquipmentKey(r.equipmentTypeKey || '');
      setEquipmentBrand(r.equipmentBrand || ''); setEquipmentModel(r.equipmentModel || ''); setEquipmentLocation(r.equipmentLocation || '');
    }).catch((e) => {
      if (!cancelled) alertDialog('No se pudo cargar el trabajo anterior', e?.message || 'Intenta de nuevo.');
    });
    return () => { cancelled = true; };
  }, [rehire]);

  const clearInvited = () => {
    setInvited(null);
    router.setParams({ rehire: '' });
  };

  const selected = useMemo(() => categories.find((c) => c.id === selectedCategory), [categories, selectedCategory]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? categories.filter((c) => c.name.toLowerCase().includes(q) || (c.parent?.name || '').toLowerCase().includes(q))
      : categories;

    const groups: { title: string; items: Category[] }[] = [];
    const map = new Map<string, Category[]>();
    for (const c of filtered) {
      const key = c.parent?.name || 'General';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    for (const [title, items] of map) groups.push({ title, items });
    groups.sort((a, b) => a.title.localeCompare(b.title));
    return groups;
  }, [categories, search]);

  const requiresRoute = !!selected?.requiresRoute;
  const requiresEquipment = !!selected?.requiresEquipment;
  // Solo los equipos de la subcategoría (p. ej. aires), más "Otro".
  const shownEquipment = useMemo(() => {
    const keys = selected?.equipmentTypeKeys ?? [];
    return keys.length ? equipmentTypes.filter((t) => keys.includes(t.key) || t.key === 'otro') : equipmentTypes;
  }, [equipmentTypes, selected?.equipmentTypeKeys]);
  // Al cambiar de subcategoría: si el equipo elegido ya no aplica, se quita; si solo hay uno, se elige.
  useEffect(() => {
    const keys = selected?.equipmentTypeKeys ?? [];
    if (!keys.length) return;
    if (equipmentKey && !keys.includes(equipmentKey) && equipmentKey !== 'otro') setEquipmentKey('');
    if (!equipmentKey && keys.length === 1) setEquipmentKey(keys[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.slug]);

  useEffect(() => {
    if (!requiresEquipment || equipmentTypes.length) return;
    api.get('/equipment-types').then(setEquipmentTypes).catch(() => {});
  }, [requiresEquipment, equipmentTypes.length]);

  useEffect(() => {
    if (!requiresRoute || !originCoords || !destCoords) {
      setRouteCoverage(0);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      routesApi
        .coverage({
          pickLat: originCoords.lat, pickLng: originCoords.lng,
          dropLat: destCoords.lat, dropLng: destCoords.lng,
          categoryId: selectedCategory, urgent: isUrgent, packageSize,
        })
        .then((r) => !cancelled && setRouteCoverage(r.count))
        .catch(() => !cancelled && setRouteCoverage(0));
    }, 600);
    return () => { cancelled = true; clearTimeout(t); };
  }, [requiresRoute, originCoords, destCoords, selectedCategory, isUrgent, packageSize]);

  const handleSubmit = async () => {
    if (!title || !description || !selectedCategory) {
      alertDialog('Campos requeridos', 'Completa titulo, descripcion y categoria');
      return;
    }
    if (requiresRoute && !destCoords) {
      alertDialog('Falta la dirección', 'Escribe la dirección de entrega para ubicarla en el mapa.');
      return;
    }
    if (serviceDay && serviceHour === null) {
      alertDialog('Falta la hora', 'Elige la hora del servicio, o deja "Sin fecha".');
      return;
    }
    if (requiresEquipment && !equipmentKey) {
      alertDialog('Falta el equipo', 'Elige el equipo al que se le hará el mantenimiento.');
      return;
    }
    // Servicio en un solo punto (p. ej. mantenimiento): dónde se hace el trabajo.
    if (!requiresRoute && !destAddress.trim()) {
      alertDialog('Falta la dirección', 'Escribe la dirección donde se hará el servicio.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/requests', {
        title,
        description,
        categoryId: selectedCategory,
        budgetMin: budgetMin ? parseFloat(budgetMin) : undefined,
        budgetMax: budgetMax ? parseFloat(budgetMax) : undefined,
        isUrgent,
        invitedProviderId: invited?.id,
        ...(serviceDay && serviceHour !== null ? { scheduledAt: serviceIso(serviceDay, serviceHour) } : {}),
        ...(requiresRoute && destCoords
          ? { address: destAddress.trim(), latitude: destCoords.lat, longitude: destCoords.lng, packageSize }
          : {}),
        ...(requiresEquipment && equipmentKey
          ? {
              equipmentTypeKey: equipmentKey,
              equipmentBrand: equipmentBrand.trim() || undefined,
              equipmentModel: equipmentModel.trim() || undefined,
              equipmentLocation: equipmentLocation.trim() || undefined,
            }
          : {}),
        ...(!requiresRoute && destAddress.trim()
          ? { address: destAddress.trim(), ...(destCoords ? { latitude: destCoords.lat, longitude: destCoords.lng } : {}) }
          : {}),
        ...(requiresRoute && originCoords
          ? {
              originLatitude: originCoords.lat,
              originLongitude: originCoords.lng,
              originAddress: originAddress || 'Punto de recogida (GPS)',
            }
          : {}),
      });
      if (invited) alertDialog('Enviada', `${invited.name} ya recibió tu solicitud. Te avisaremos cuando responda.`);
      else alertDialog('Publicada', 'Tu solicitud ha sido publicada. Los ofertantes cercanos seran notificados.');
      clearInvited();
      setTitle(''); setDescription(''); setBudgetMin(''); setBudgetMax('');
      setSelectedCategory(''); setIsUrgent(false);
      setDestAddress(''); setDestCoords(null); setOriginCoords(null); setOriginAddress(''); setGeocodeFailed(false);
      setPackageSize('SMALL');
      setEquipmentKey(''); setEquipmentBrand(''); setEquipmentModel(''); setEquipmentLocation('');
      setServiceDay(''); setServiceHour(null);
      router.push('/(tabs)/my-requests');
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo publicar la solicitud');
    } finally {
      setLoading(false);
    }
  };

  const pickCategory = (id: string) => {
    setSelectedCategory(id);
    setPickerOpen(false);
    setSearch('');
  };

  /** Geocodifica (Nominatim/OpenStreetMap, sin costo) ~700ms despues de dejar de escribir. */
  const onDestAddressChange = (value: string) => {
    setDestAddress(value);
    setDestCoords(null);
    setGeocodeFailed(false);
    if (geocodeTimer.current) clearTimeout(geocodeTimer.current);
    const address = value.trim();
    if (address.length < 6) return;
    geocodeTimer.current = setTimeout(() => geocodeAddress(address), 700);
  };

  const geocodeAddress = async (address: string) => {
    setGeocoding(true);
    setGeocodeFailed(false);
    try {
      const q = encodeURIComponent(`${address}, Colombia`);
      // Nominatim exige identificar la app (Referer o User-Agent) por su
      // politica de uso: https://operations.osmfoundation.org/policies/nominatim/
      // El navegador web (InOut) manda un Referer real automaticamente, pero
      // fetch() en Android/iOS no manda Referer y usa un User-Agent generico
      // (ej. okhttp), que Nominatim suele bloquear o devolver vacio. Sin este
      // header, la busqueda de direccion fallaba siempre en la app movil.
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`, {
        headers: { 'User-Agent': 'ShotraApp/1.0 (contacto@cyclonet.com.co)' },
      });
      const results: Array<{ lat: string; lon: string }> = res.ok ? await res.json() : [];
      const hit = results?.[0];
      setDestCoords(hit ? { lat: parseFloat(hit.lat), lng: parseFloat(hit.lon) } : null);
      setGeocodeFailed(!hit);
    } catch {
      setDestCoords(null);
      setGeocodeFailed(true);
    } finally {
      setGeocoding(false);
    }
  };

  /** Captura la ubicacion GPS como punto de recogida (origen). */
  const useMyLocationAsOrigin = async () => {
    setGettingLocation(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        alertDialog('Permiso necesario', 'Activa el permiso de ubicación para capturar el punto de recogida.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      setOriginCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setOriginAddress('');
    } catch {
      alertDialog('Error', 'No se pudo obtener tu ubicación.');
    } finally {
      setGettingLocation(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text variant="sectionLabel" muted>Shotra</Text>
      <Text variant="h1">Publicar solicitud</Text>
      <Text variant="body" muted style={{ marginTop: 4 }}>Describe lo que necesitas y recibe propuestas</Text>

      {invited && (
        <Card padding={14} rounded={radius.lg} style={styles.invited}>
          <IconChip icon="heart" color="red" />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Para {invited.name}</Text>
            <Text variant="caption" muted>
              La recibe primero solo esa persona. Si no puede o no responde en {isUrgent ? '2 horas' : '24 horas'} (menos si la fecha está cerca), la abrimos a los demás.
            </Text>
          </View>
          <TouchableOpacity onPress={clearInvited} style={styles.invitedClose} accessibilityRole="button" accessibilityLabel="Publicar para todos">
            <Ionicons name="close-circle" size={22} color={theme.textMuted} />
          </TouchableOpacity>
        </Card>
      )}

      {/* Categoria */}
      <SectionLabel>Categoria *</SectionLabel>
      <PressableCard padding={14} rounded={radius.lg} onPress={() => setPickerOpen(true)} style={styles.selector}>
        <IconChip icon={selected ? catIcon(selected.name) : 'grid-outline'} color="red" />
        <View style={{ flex: 1 }}>
          {selected ? (
            <>
              <Text variant="bodyStrong">{selected.name}</Text>
              {selected.parent?.name && <Text variant="caption" muted>{selected.parent.name}</Text>}
            </>
          ) : (
            <Text variant="body" muted>Selecciona una categoria</Text>
          )}
        </View>
        <Ionicons name="chevron-down" size={20} color={theme.textMuted} />
      </PressableCard>

      {/* Equipo: solo para categorias de mantenimiento */}
      {requiresEquipment && (
        <>
          <SectionLabel>Equipo *</SectionLabel>
          <View style={styles.equipGrid}>
            {shownEquipment.map((t) => {
              const sel = equipmentKey === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => setEquipmentKey(t.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={t.name}
                  style={[styles.equipChip, { borderColor: sel ? theme.accent : theme.glassBorder, backgroundColor: sel ? theme.accentSoft : theme.glass }]}
                >
                  <Ionicons name={equipmentIcon(t.key)} size={18} color={sel ? theme.accent : theme.textMuted} />
                  <Text variant="bodyStrong" color={sel ? theme.accent : theme.text} numberOfLines={2} style={{ flex: 1 }}>{t.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {!equipmentTypes.length && <Text variant="caption" muted>Cargando los equipos...</Text>}
          {!!equipmentKey && (
            <>
              <View style={[styles.sizeRow, { marginTop: spacing[3] }]}>
                <View style={{ flex: 1 }}>
                  <SectionLabel>Marca</SectionLabel>
                  <Input value={equipmentBrand} onChangeText={setEquipmentBrand} placeholder="Ej: LG" />
                </View>
                <View style={{ flex: 1 }}>
                  <SectionLabel>Modelo</SectionLabel>
                  <Input value={equipmentModel} onChangeText={setEquipmentModel} placeholder="Opcional" />
                </View>
              </View>
              <SectionLabel>Dónde está el equipo</SectionLabel>
              <Input value={equipmentLocation} onChangeText={setEquipmentLocation} placeholder="Ej: Comedor, Torre A, Sala de máquinas" />
            </>
          )}
        </>
      )}

      {/* Trayecto: solo para categorias de recogida -> entrega (ej. domicilios) */}
      {!!selected && !requiresRoute && (
        <>
          <SectionLabel>Dirección del servicio *</SectionLabel>
          <Input
            value={destAddress}
            onChangeText={onDestAddressChange}
            placeholder="Ej: Calle 10 #20-30, Barrio Centro"
          />
          {geocoding && (
            <View style={styles.geoStatus}>
              <ActivityIndicator size="small" color={theme.accent} />
              <Text variant="caption" muted>Buscando dirección...</Text>
            </View>
          )}
          {!geocoding && geocodeFailed && (
            <Text variant="caption" muted style={{ marginTop: 4 }}>
              No ubicamos esa dirección en el mapa; igual se envía tal como la escribiste.
            </Text>
          )}
          {!geocoding && destCoords && (
            <Text variant="caption" style={{ color: theme.success, marginTop: 4 }}>
              ✔ Dirección ubicada en el mapa
            </Text>
          )}
        </>
      )}

      {requiresRoute && (
        <>
          <SectionLabel>Dirección de entrega *</SectionLabel>
          <Input
            value={destAddress}
            onChangeText={onDestAddressChange}
            placeholder="Ej: Calle 10 #20-30, Barrio Centro"
          />
          {geocoding && (
            <View style={styles.geoStatus}>
              <ActivityIndicator size="small" color={theme.accent} />
              <Text variant="caption" muted>Buscando dirección...</Text>
            </View>
          )}
          {!geocoding && geocodeFailed && (
            <Text variant="caption" style={{ color: theme.danger, marginTop: 4 }}>
              No se encontró esa dirección. Verifica que esté bien escrita.
            </Text>
          )}
          {!geocoding && destCoords && (
            <Text variant="caption" style={{ color: theme.success, marginTop: 4 }}>
              ✔ Dirección ubicada en el mapa
            </Text>
          )}

          <PressableCard
            padding={12}
            rounded={radius.lg}
            onPress={useMyLocationAsOrigin}
            style={[styles.selector, { marginTop: spacing[3] }]}
          >
            <IconChip icon="navigate" color={originCoords ? 'green' : 'red'} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{originCoords ? 'Punto de recogida capturado' : 'Usar mi ubicación como punto de recogida'}</Text>
              <Text variant="caption" muted>Opcional: de dónde recoge el domiciliario</Text>
            </View>
            {gettingLocation ? <ActivityIndicator size="small" color={theme.accent} /> : <Ionicons name="location-outline" size={20} color={theme.textMuted} />}
          </PressableCard>

          {(originCoords || destCoords) && (
            <View style={{ marginTop: spacing[3] }}>
              <RouteMapView origin={originCoords} destination={destCoords} />
            </View>
          )}

          <SectionLabel>Tamaño del paquete</SectionLabel>
          <View style={styles.sizeRow}>
            {PACKAGE_OPTIONS.map((o) => {
              const sel = packageSize === o.value;
              return (
                <TouchableOpacity
                  key={o.value}
                  onPress={() => setPackageSize(o.value)}
                  style={[styles.sizeChip, { borderColor: sel ? theme.accent : theme.glassBorder, backgroundColor: sel ? theme.accentSoft : theme.glass }]}
                >
                  <Text variant="bodyStrong" color={sel ? theme.accent : theme.text}>{o.label}</Text>
                  <Text variant="micro" muted>{o.hint}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {routeCoverage > 0 && (
            <View style={[styles.geoStatus, { marginTop: spacing[3] }]}>
              <Ionicons name="navigate" size={16} color={theme.success} />
              <Text variant="caption" style={{ color: theme.success, flex: 1 }}>
                {routeCoverage === 1
                  ? '1 domiciliario ya pasa por aquí y podría llevarlo.'
                  : `${routeCoverage} domiciliarios ya pasan por aquí y podrían llevarlo.`}
              </Text>
            </View>
          )}
        </>
      )}

      <SectionLabel>¿Para cuándo lo necesitas?</SectionLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
        {[{ key: '', label: 'Sin fecha' }, ...days].map((d) => {
          const sel = serviceDay === d.key;
          return (
            <TouchableOpacity
              key={d.key || 'none'}
              onPress={() => pickDay(d.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              style={[styles.dayChip, { borderColor: sel ? theme.accent : theme.glassBorder, backgroundColor: sel ? theme.accentSoft : theme.glass }]}
            >
              <Text variant="bodyStrong" color={sel ? theme.accent : theme.text}>{d.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {!!serviceDay && (
        hours.length ? (
          <View style={[styles.equipGrid, { marginTop: spacing[2] }]}>
            {hours.map((h) => {
              const sel = serviceHour === h;
              return (
                <TouchableOpacity
                  key={h}
                  onPress={() => setServiceHour(h)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  style={[styles.hourChip, { borderColor: sel ? theme.accent : theme.glassBorder, backgroundColor: sel ? theme.accentSoft : theme.glass }]}
                >
                  <Text variant="caption" color={sel ? theme.accent : theme.text} style={{ fontWeight: '700' }}>{hourLabel(h)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <Text variant="caption" muted style={{ marginTop: 4 }}>Hoy ya no quedan horas disponibles. Elige otro día.</Text>
        )
      )}
      <Text variant="caption" muted style={{ marginTop: 4 }}>
        Opcional. Si la eliges, el técnico la verá en su agenda.
      </Text>

      <SectionLabel>Titulo *</SectionLabel>
      <Input value={title} onChangeText={setTitle} placeholder="Ej: Necesito delivery de comida" />

      <SectionLabel>Descripcion *</SectionLabel>
      <Input value={description} onChangeText={setDescription} placeholder="Detalla tu necesidad..." multiline numberOfLines={4} />

      <SectionLabel>Presupuesto (COP)</SectionLabel>
      <View style={styles.row}>
        <Input containerStyle={styles.half} value={budgetMin} onChangeText={setBudgetMin} placeholder="Minimo" keyboardType="numeric" />
        <Input containerStyle={styles.half} value={budgetMax} onChangeText={setBudgetMax} placeholder="Maximo" keyboardType="numeric" />
      </View>

      <PressableCard
        padding={14}
        rounded={radius.lg}
        onPress={() => setIsUrgent(!isUrgent)}
        style={[styles.urgentToggle, isUrgent && { borderColor: theme.danger }]}
      >
        <IconChip icon={isUrgent ? 'flash' : 'flash-outline'} color={isUrgent ? 'red' : 'neutral'} />
        <Text variant="bodyStrong" color={isUrgent ? theme.danger : theme.textMuted}>Urgente (expira en 24h)</Text>
      </PressableCard>

      <Button
        label={loading ? 'Enviando...' : invited ? `Enviar a ${invited.name}` : 'Publicar solicitud'}
        variant="gradient"
        icon={invited ? 'paper-plane' : 'megaphone'}
        fullWidth
        loading={loading}
        onPress={handleSubmit}
        style={{ marginTop: spacing[6] }}
      />

      {/* Modal selector de categoria */}
      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={[styles.modalSheet, { backgroundColor: theme.surface }]} onPress={() => {}}>
            <View style={[styles.modalHandle, { backgroundColor: theme.glassBorder }]} />
            <Text variant="h2" style={{ marginBottom: spacing[4] }}>Selecciona una categoria</Text>

            <View style={[styles.searchBox, { backgroundColor: theme.glass, borderColor: theme.glassBorder }]}>
              <Ionicons name="search" size={18} color={theme.textMuted} />
              <TextInput
                style={[typography.body, styles.searchInput, { color: theme.inputText }]}
                value={search}
                onChangeText={setSearch}
                placeholder="Buscar categoria..."
                placeholderTextColor={theme.inputPlaceholder}
                autoFocus
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={theme.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={grouped}
              keyExtractor={(g) => g.title}
              style={styles.modalList}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              renderItem={({ item: group }) => (
                <View style={{ marginBottom: spacing[4] }}>
                  <Text variant="sectionLabel" muted style={{ marginBottom: spacing[2] }}>{group.title}</Text>
                  {group.items.map((cat) => {
                    const isSel = cat.id === selectedCategory;
                    return (
                      <PressableCard
                        key={cat.id}
                        padding={12}
                        rounded={radius.lg}
                        onPress={() => pickCategory(cat.id)}
                        style={[styles.catRow, isSel && { borderColor: theme.accent, backgroundColor: theme.accentSoft }]}
                      >
                        <IconChip icon={catIcon(cat.name)} color="red" size={32} />
                        <Text variant="bodyStrong" style={{ flex: 1 }}>{cat.name}</Text>
                        {isSel && <Ionicons name="checkmark-circle" size={20} color={theme.accent} />}
                      </PressableCard>
                    );
                  })}
                </View>
              )}
              ListEmptyComponent={
                <View style={styles.emptyPicker}>
                  <IconChip icon="search-outline" color="neutral" size={48} />
                  <Text variant="body" muted style={{ marginTop: spacing[3] }}>Sin resultados para "{search}"</Text>
                </View>
              }
            />
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing[5], paddingTop: headerTop(60), paddingBottom: 120 },
  row: { flexDirection: 'row', gap: spacing[3] },
  half: { flex: 1 },
  geoStatus: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[2] },
  invited: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginTop: spacing[4] },
  invitedClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  selector: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  sizeRow: { flexDirection: 'row', gap: spacing[2] },
  equipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  dayRow: { gap: spacing[2], paddingVertical: 2 },
  dayChip: { borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: spacing[3], paddingVertical: spacing[2], minHeight: 44, justifyContent: 'center' },
  hourChip: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing[2], paddingVertical: spacing[2], minWidth: 84, alignItems: 'center' },
  equipChip: { flexBasis: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[2], borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: spacing[3], paddingVertical: spacing[2], minHeight: 48 },
  sizeChip: { flex: 1, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: spacing[3], paddingVertical: spacing[2] },
  urgentToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginTop: spacing[5] },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: radius['2xl'], borderTopRightRadius: radius['2xl'], padding: spacing[5], maxHeight: '82%' },
  modalHandle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginBottom: spacing[4] },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], borderRadius: radius.lg, borderWidth: 1, paddingHorizontal: spacing[4], marginBottom: spacing[3] },
  searchInput: { flex: 1, paddingVertical: spacing[3] },
  modalList: { flexGrow: 0 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginBottom: spacing[2] },
  emptyPicker: { alignItems: 'center', paddingVertical: spacing[10] },
});
