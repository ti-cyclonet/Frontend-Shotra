import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Image, Modal } from 'react-native';
import { useState, useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../src/services/api';
import { confirmDialog, alertDialog } from '../../src/services/dialog';
import { useGlass } from '../../src/context/ThemeProvider';
import { RouteMapView } from '../../src/components/RouteMapView';
import { RequestQuestions } from '../../src/components/RequestQuestions';
import { VerifiedBadge } from '../../src/components/VerifiedBadge';
import { PersonSafetyLink } from '../../src/components/PersonSafetyLink';
import { ReputationLine } from '../../src/components/Reputation';
import { confirmSeriesDate } from '../../src/services/series';
import { packageLabel } from '../../src/services/routes';
import { spacing } from '../../src/components/ui';
import { useNav, useRouteParams, headerTop } from '../../src/web/nav';
import { formatServiceDate, frequencyLabel, serviceIso } from '../../src/utils/serviceDate';
import { ServiceDatePicker, ServiceDateValue } from '../../src/components/ServiceDatePicker';

export default function RequestDetailScreen() {
  const nav = useNav();
  // routeId: se llega desde "Mi ruta" para ofertar En ruta
  const { id, routeId } = useRouteParams<{ id: string; routeId: string }>();
  const glass = useGlass();
  const theme = glass.theme;
  const [request, setRequest] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showProposalForm, setShowProposalForm] = useState(!!routeId);
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [estimatedTime, setEstimatedTime] = useState('');
  // Fecha en que el ofertante puede hacer el trabajo (opcional)
  const [proposedDate, setProposedDate] = useState<ServiceDateValue>({ day: '', hour: null });
  const [submitting, setSubmitting] = useState(false);

  const [myProfileId, setMyProfileId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // Fotos de mi portafolio para elegir cuáles mostrar en ESTA propuesta (máx. 3)
  const [myPortfolio, setMyPortfolio] = useState<any[]>([]);
  const [selectedImageIds, setSelectedImageIds] = useState<string[]>([]);

  useEffect(() => {
    if (id) {
      api.get(`/requests/${id}`)
        .then(setRequest)
        .catch(() => alertDialog('Error', 'No se pudo cargar la solicitud'))
        .finally(() => setLoading(false));
    }
    // Obtener mi perfil para saber si soy el solicitante, y traer mi
    // portafolio para poder elegir fotos al enviar una propuesta. Se
    // preseleccionan las que ya marqué como "mostrar en mi oferta" por
    // defecto (editable antes de enviar).
    api.get('/profiles/me').then((p: any) => {
      setMyProfileId(p?.id);
      const portfolio = p?.portfolio || [];
      setMyPortfolio(portfolio);
      setSelectedImageIds(portfolio.filter((i: any) => i.showInOffer).slice(0, 3).map((i: any) => i.id));
    }).catch(() => {});
  }, [id]);

  const toggleImageSelection = (itemId: string) => {
    setSelectedImageIds((prev) => {
      if (prev.includes(itemId)) return prev.filter((i) => i !== itemId);
      if (prev.length >= 3) {
        alertDialog('Límite alcanzado', 'Puedes elegir hasta 3 fotos para esta oferta.');
        return prev;
      }
      return [...prev, itemId];
    });
  };

  // El perfil público de un ofertante (portafolio + comentarios) solo debe
  // poder verse mientras hay un contrato ACTIVO con ese ofertante en esta
  // solicitud: ni antes (mientras solo se comparan ofertas pendientes) ni
  // después de que el contrato ya finalizó.
  const ACTIVE_CONTRACT_STATUSES = ['PENDING', 'SIGNED', 'IN_PROGRESS', 'PENDING_CONFIRMATION', 'DISPUTED'];
  const isProviderProfileAccessible = (providerId: string): boolean => {
    const contract = request?.contract;
    if (!contract) return false;
    return contract.providerId === providerId && ACTIVE_CONTRACT_STATUSES.includes(contract.status);
  };

  const acceptProposal = async (proposalId: string) => {
    const ok = await confirmDialog(
      'Aceptar propuesta',
      'Al aceptar, las demas propuestas seran rechazadas automaticamente.',
      'Aceptar',
    );
    if (!ok) return;
    try {
      const res: any = await api.patch(`/proposals/${proposalId}/accept`, {});
      const updated = await api.get(`/requests/${id}`);
      setRequest(updated);
      if (res?.contractId) {
        const goContract = await confirmDialog(
          'Propuesta aceptada',
          `Contrato ${res.contractCode || ''} generado. Ya puedes firmarlo.`,
          'Ver contrato',
          'Mas tarde',
        );
        if (goContract) nav.open(`/contract/${res.contractId}`);
      } else {
        alertDialog('Propuesta aceptada', 'Se genero el contrato de servicio.');
      }
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo aceptar');
    }
  };

  const rejectProposal = async (proposalId: string) => {
    const ok = await confirmDialog('Rechazar propuesta', 'Seguro que deseas rechazar esta propuesta?', 'Rechazar');
    if (!ok) return;
    try {
      await api.patch(`/proposals/${proposalId}/reject`, {});
      const updated = await api.get(`/requests/${id}`);
      setRequest(updated);
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo rechazar');
    }
  };

  // Solicitud directa: el elegido no puede tomarla, o el solicitante no quiere esperar más
  const changeDirect = async (action: 'decline' | 'open') => {
    const ok = action === 'decline'
      ? await confirmDialog('No puedo tomarla', 'Le avisaremos al solicitante y la abriremos a otros ofertantes.', 'Confirmar')
      : await confirmDialog('Abrir a todos', 'La verán los demás ofertantes y podrás recibir más propuestas.', 'Abrir');
    if (!ok) return;
    try {
      const res: any = await api.patch(`/requests/${id}/${action}`, {});
      alertDialog('Listo', res?.message || 'Solicitud actualizada.');
      setRequest(await api.get(`/requests/${id}`));
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo actualizar la solicitud');
    }
  };

  // Fecha de un servicio repetido: el ofertante la confirma con el precio ya acordado
  const confirmDate = async () => {
    setSubmitting(true);
    const contractId = await confirmSeriesDate(id!, formatServiceDate(request.scheduledAt), request.series.price);
    setSubmitting(false);
    setRequest(await api.get(`/requests/${id}`).catch(() => request));
    if (contractId) nav.open(`/contract/${contractId}`);
  };

  const submitProposal = async () => {
    if (!price || !description) {
      alertDialog('Campos requeridos', 'Ingresa el precio y una descripcion de tu propuesta');
      return;
    }
    if (proposedDate.day && proposedDate.hour === null) {
      alertDialog('Falta la hora', 'Elige a qué hora puedes ir ese día, o quita la fecha.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/proposals', {
        requestId: id,
        price: parseFloat(price),
        description,
        estimatedTime: estimatedTime || undefined,
        proposedAt: proposedDate.day && proposedDate.hour !== null ? serviceIso(proposedDate.day, proposedDate.hour) : undefined,
        imageIds: selectedImageIds.length > 0 ? selectedImageIds : undefined,
        routeId: routeId || undefined,
      });
      alertDialog('Propuesta enviada', 'El solicitante revisara tu propuesta y te notificara.');
      setShowProposalForm(false);
      // Recargar para ver la propuesta en la lista
      const updated = await api.get(`/requests/${id}`);
      setRequest(updated);
    } catch (err: any) {
      alertDialog('Error', err.message || 'No se pudo enviar la propuesta');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <View style={[styles.container, { backgroundColor: theme.background }]}><Text style={[styles.loadingText, { color: theme.textMuted }]}>Cargando...</Text></View>;
  }

  if (!request) {
    return <View style={[styles.container, { backgroundColor: theme.background }]}><Text style={[styles.loadingText, { color: theme.textMuted }]}>Solicitud no encontrada</Text></View>;
  }

  const isDirect = !!request.invitedUntil && ['PUBLISHED', 'IN_PROPOSALS'].includes(request.status);
  const directLimit = request.invitedUntil
    ? new Date(request.invitedUntil).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : '';
  // Oferta vigente del elegido (la única posible mientras es directa)
  const iProposed = isDirect && request.proposals?.some((p: any) => p.status === 'PENDING');

  return (
    <>
    <ScrollView style={[styles.container, { backgroundColor: theme.background }]} contentContainerStyle={styles.content}>
      {/* Header con botón volver */}
      <TouchableOpacity style={styles.backButton} onPress={() => nav.back('/(tabs)/feed')}>
        <Ionicons name="arrow-back" size={22} color={theme.text} />
        <Text style={[styles.backText, { color: theme.text }]}>Volver</Text>
      </TouchableOpacity>

      {/* Detalle de la solicitud */}
      <View style={[styles.card, glass.card]}>
        <View style={styles.categoryRow}>
          <View style={[styles.categoryBadge, glass.chip]}>
            <Text style={[styles.categoryText, { color: theme.text }]}>{request.category?.name}</Text>
          </View>
          {request.isUrgent && (
            <View style={styles.urgentBadge}>
              <Ionicons name="flash" size={12} color="#fff" />
              <Text style={styles.urgentText}>Urgente</Text>
            </View>
          )}
        </View>

        <Text style={[styles.title, { color: theme.text }]}>{request.title}</Text>
        <Text style={[styles.description, { color: theme.textMuted }]}>{request.description}</Text>

        {request.address && (
          <View style={styles.infoRow}>
            <Ionicons name="location" size={16} color={theme.textMuted} />
            <Text style={[styles.infoText, { color: theme.textMuted }]}>{request.address}</Text>
          </View>
        )}

        {!!request.scheduledAt && (
          <View style={styles.infoRow}>
            <Ionicons name="calendar" size={16} color={theme.textMuted} />
            <Text style={[styles.infoText, { color: theme.textMuted }]}>Para el {formatServiceDate(request.scheduledAt)}{request.series ? ` · se repite ${frequencyLabel(request.series.frequency).toLowerCase()}` : ''}</Text>
          </View>
        )}

        {!!request.equipmentTypeName && (
          <View style={styles.infoRow}>
            <Ionicons name="construct" size={16} color={theme.textMuted} />
            <Text style={[styles.infoText, { color: theme.textMuted }]}>
              {[request.equipmentTypeName, [request.equipmentBrand, request.equipmentModel].filter(Boolean).join(' '), request.equipmentLocation]
                .filter(Boolean).join(' · ')}
            </Text>
          </View>
        )}

        {request.packageSize && (
          <View style={styles.infoRow}>
            <Ionicons name="cube" size={16} color={theme.textMuted} />
            <Text style={[styles.infoText, { color: theme.textMuted }]}>Paquete {packageLabel(request.packageSize).toLowerCase()}</Text>
          </View>
        )}

        {(request.budgetMin || request.budgetMax) && (
          <View style={styles.infoRow}>
            <Ionicons name="cash" size={16} color={theme.accent} />
            <Text style={[styles.budgetText, { color: theme.accent }]}>
              {request.budgetMin && request.budgetMax
                ? request.budgetMin === request.budgetMax
                  ? `$${request.budgetMin.toLocaleString()}`
                  : `$${request.budgetMin.toLocaleString()} - $${request.budgetMax.toLocaleString()}`
                : request.budgetMin
                  ? `Desde $${request.budgetMin.toLocaleString()}`
                  : `Hasta $${request.budgetMax!.toLocaleString()}`
              } COP
            </Text>
          </View>
        )}

        {request.isRequester && request.alertedProviders > 0 && ['PUBLISHED', 'IN_PROPOSALS'].includes(request.status) && (
          <View style={styles.infoRow}>
            <Ionicons name="notifications" size={16} color={theme.textMuted} />
            <Text style={[styles.infoText, { color: theme.textMuted }]}>
              Avisamos a {request.alertedProviders} {request.alertedProviders === 1 ? 'ofertante' : 'ofertantes'} de esta solicitud
            </Text>
          </View>
        )}

        {/* Mapa de trayecto: solo si la categoría es de recogida -> entrega y hay al menos un punto */}
        {(request.originLatitude || request.latitude) && (
          <View style={{ marginTop: spacing[3] }}>
            <RouteMapView
              origin={request.originLatitude ? { lat: request.originLatitude, lng: request.originLongitude } : null}
              destination={request.latitude ? { lat: request.latitude, lng: request.longitude } : null}
            />
          </View>
        )}

        <View style={[styles.requesterRow, { borderTopColor: theme.glassBorder }]}>
          <View style={[styles.avatarSmall, glass.chip]}>
            {request.requester?.avatarUrl ? (
              <Image source={{ uri: request.requester.avatarUrl }} style={styles.avatarSmallImg} />
            ) : (
              <Ionicons name="person" size={14} color={theme.textMuted} />
            )}
          </View>
          <Text style={[styles.requesterName, { color: theme.text }]}>{request.requester?.displayName}</Text>
          {!request.requester?.reputation && request.requester?.averageRating > 0 && (
            <Text style={styles.rating}>★ {request.requester.averageRating.toFixed(1)}</Text>
          )}
        </View>
        {/* Reputación del solicitante (como solicitante): ayuda al ofertante a decidir si ofertar */}
        {request.requester?.reputation && myProfileId !== request.requester?.id && (
          <ReputationLine reputation={request.requester.reputation} role="REQUESTER" mutedColor={theme.textMuted} />
        )}
        {!!myProfileId && myProfileId !== request.requester?.id && (
          <PersonSafetyLink profileId={request.requester?.id} name={request.requester?.displayName} requestId={request.id} />
        )}
      </View>

      {/* Vencimiento: aviso si venció, o cuánto le queda si sigue abierta */}
      {(request.status === 'EXPIRED' || request.expiredNow) ? (
        <View style={[styles.expiryBanner, { backgroundColor: theme.glassBorder }]}>
          <Ionicons name="time-outline" size={18} color={theme.textMuted} />
          <Text style={[styles.expiryText, { color: theme.text }]}>
            Esta publicación venció y ya no recibe propuestas.
            {myProfileId === request.requester?.id ? ' Puedes volver a publicarla desde Mis solicitudes.' : ''}
          </Text>
        </View>
      ) : isDirect ? (
        <View style={[styles.expiryBanner, { backgroundColor: theme.glassBorder, flexWrap: 'wrap' }]}>
          <Ionicons name="heart" size={18} color={theme.accent} />
          <Text style={[styles.expiryText, { color: theme.text }]}>
            {request.isInvited
              ? `${request.requester?.displayName} te la envió solo a ti.${iProposed ? '' : ` Responde antes del ${directLimit}; después se abre a otros ofertantes.`}`
              : iProposed
                ? `Solo la ve ${request.invitedProvider?.displayName}, que ya te envió su propuesta.`
                : `Solo la ve ${request.invitedProvider?.displayName}. Si no responde antes del ${directLimit}, la abrimos a los demás ofertantes.`}
          </Text>
          {request.isInvited && request.series && !iProposed && (
            <TouchableOpacity
              onPress={confirmDate}
              disabled={submitting}
              style={[styles.directBtn, { backgroundColor: theme.accent, borderRadius: 14, opacity: submitting ? 0.5 : 1 }]}
              accessibilityRole="button"
            >
              <Text style={{ color: theme.accentText, fontWeight: '800' }}>Confirmar por ${request.series.price.toLocaleString()}</Text>
            </TouchableOpacity>
          )}
          {(request.isRequester || (request.isInvited && !iProposed)) && (
            <TouchableOpacity onPress={() => changeDirect(request.isRequester ? 'open' : 'decline')} style={styles.directBtn} accessibilityRole="button">
              <Text style={{ color: theme.accent, fontWeight: '700' }}>{request.isRequester ? 'Abrirla a todos ya' : 'No puedo tomarla'}</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : request.closesAt && new Date(request.closesAt).getTime() > Date.now() ? (
        <View style={[styles.expiryBanner, { backgroundColor: theme.glassBorder }]}>
          <Ionicons name="hourglass-outline" size={18} color={theme.accent} />
          <Text style={[styles.expiryText, { color: theme.text }]}>
            Recibe propuestas hasta el {new Date(request.closesAt).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.
          </Text>
        </View>
      ) : null}

      {/* Contrato generado */}
      {request.contract && (
        <TouchableOpacity style={[styles.contractButton, { backgroundColor: theme.success }]} onPress={() => nav.open(`/contract/${request.contract.id}`)}>
          <Ionicons name="document-text" size={18} color="#fff" />
          <Text style={[styles.contractButtonText, { color: '#fff' }]}>Ver contrato {request.contract.code}</Text>
          <Ionicons name="chevron-forward" size={18} color="#fff" />
        </TouchableOpacity>
      )}

      {/* Chat: se habilita cuando la propuesta fue aceptada y AMBAS partes
          firmaron el contrato; con el trabajo Completado/Evaluado se abre en
          solo lectura (se habilita de nuevo si vuelven a contratar). */}
      {myProfileId && request.contract?.requesterSignedAt && request.contract?.providerSignedAt &&
        (myProfileId === request.requesterId || request.contract?.providerId === myProfileId) && (() => {
          const closed = request.contract?.status === 'COMPLETED' || request.contract?.status === 'EVALUATED';
          return (
            <TouchableOpacity
              style={[styles.contractButton, { backgroundColor: closed ? theme.textMuted : theme.accent }]}
              onPress={() => nav.open(`/chat/${request.id}`)}
            >
              <Ionicons name="chatbubbles" size={18} color={theme.accentText} />
              <Text style={[styles.contractButtonText, { color: theme.accentText }]}>
                {closed ? 'Ver chat (solo lectura)' : 'Chat'}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.accentText} />
            </TouchableOpacity>
          );
        })()}

      <RequestQuestions requestId={request.id} requesterName={request.requester?.displayName} />

      {/* Propuestas existentes */}
      {request.proposals?.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {/* Un ofertante solo recibe su propia propuesta (el backend filtra las demás) */}
            {request.isRequester === false ? 'Tu propuesta' : `Propuestas (${request.proposals.length})`}
          </Text>
          {request.proposals.map((p: any) => (
            <View key={p.id} style={[styles.proposalCard, glass.cardStrong]}>
              <View style={styles.proposalHeader}>
                <TouchableOpacity
                  style={styles.providerRow}
                  disabled={!p.provider?.id || !isProviderProfileAccessible(p.provider.id)}
                  onPress={() => nav.open(`/provider/${p.provider.id}`)}
                >
                  {/* Avatar del ofertante (o ícono si no tiene foto) */}
                  <View style={[styles.providerAvatar, glass.chip]}>
                    {p.provider?.avatarUrl ? (
                      <Image source={{ uri: p.provider.avatarUrl }} style={styles.providerAvatarImg} />
                    ) : (
                      <Ionicons name="person" size={14} color={theme.textMuted} />
                    )}
                  </View>
                  <Text style={[styles.providerName, { color: theme.text }]}>{p.provider?.displayName}</Text>
                </TouchableOpacity>
                <Text style={[styles.proposalPrice, { color: theme.accent }]}>${p.price.toLocaleString()}</Text>
              </View>
              <Text style={[styles.proposalDesc, { color: theme.textMuted }]}>{p.description}</Text>
              {p.estimatedTime && <Text style={[styles.proposalTime, { color: theme.textMuted }]}>Tiempo: {p.estimatedTime}</Text>}
              {!!p.proposedAt && (
                <Text style={[styles.proposalTime, { color: theme.text, fontWeight: '700' }]}>
                  <Ionicons name="calendar" size={12} color={theme.text} /> Puede ir el {formatServiceDate(p.proposedAt)}
                </Text>
              )}
              {/* Oferta "En ruta": el ofertante ya pasa por aquí (el solicitante no ve su ruta) */}
              {p.viaRoute && (
                <View style={styles.viaRouteTag}>
                  <Ionicons name="navigate" size={12} color="#fff" />
                  <Text style={styles.recommendedText}>En ruta: ya pasa por tu zona</Text>
                </View>
              )}
              {p.recommended && (
                <View style={styles.recommendedTag}>
                  <Ionicons name="sparkles" size={12} color="#fff" />
                  <Text style={styles.recommendedText}>Recomendada por su reputación</Text>
                </View>
              )}
              <VerifiedBadge verifiedAt={p.provider?.identityVerifiedAt} />
              {p.provider?.reputation ? (
                <ReputationLine reputation={p.provider.reputation} role="PROVIDER" completedJobs={p.provider.completedJobs} mutedColor={theme.textMuted} />
              ) : p.provider?.averageRating > 0 ? (
                <Text style={styles.providerRating}>★ {p.provider.averageRating.toFixed(1)} · {p.provider.completedJobs} trabajos</Text>
              ) : null}
              {p.images?.length > 0 && (
                <View style={styles.offerImagesRow}>
                  {p.images.map((img: any) => (
                    <TouchableOpacity key={img.id} onPress={() => setPreviewImage(img.imageUrl)}>
                      <Image source={{ uri: img.imageUrl }} style={styles.offerImage} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {/* El perfil del ofertante (portafolio + comentarios) solo es visible
                  mientras hay un contrato ACTIVO con ese ofertante puntual — no
                  antes (mientras solo se comparan ofertas) ni después de que el
                  contrato finaliza. */}
              {p.provider?.id && isProviderProfileAccessible(p.provider.id) && (
                <TouchableOpacity
                  style={[styles.viewProfileBtn, { borderColor: theme.accent }]}
                  onPress={() => nav.open(`/provider/${p.provider.id}`)}
                >
                  <Ionicons name="images-outline" size={14} color={theme.accent} />
                  <Text style={[styles.viewProfileBtnText, { color: theme.accent }]}>Ver perfil, trabajos y comentarios</Text>
                </TouchableOpacity>
              )}
              {/* Botones aceptar/rechazar (solo para el solicitante, propuestas pendientes) */}
              {myProfileId === request.requester?.id && p.status === 'PENDING' && (
                <View style={styles.proposalActions}>
                  <TouchableOpacity style={styles.rejectBtn} onPress={() => rejectProposal(p.id)}>
                    <Text style={styles.rejectBtnText}>Rechazar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.acceptBtn, { backgroundColor: theme.accent }]} onPress={() => acceptProposal(p.id)}>
                    <Text style={[styles.acceptBtnText, { color: theme.accentText }]}>Aceptar</Text>
                  </TouchableOpacity>
                </View>
              )}
              {p.status === 'ACCEPTED' && (
                <View style={styles.acceptedBadge}>
                  <Ionicons name="checkmark-circle" size={16} color={theme.accent} />
                  <Text style={[styles.acceptedText, { color: theme.accent }]}>Aceptada</Text>
                </View>
              )}
              {p.status === 'REJECTED' && (
                <View style={styles.rejectedBadge}>
                  <Text style={styles.rejectedText}>Rechazada</Text>
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Botón para enviar propuesta (solo si sigue abierta a propuestas y no soy el solicitante) */}
      {!showProposalForm
        && !request.contract
        && myProfileId !== request.requester?.id
        && ['PUBLISHED', 'IN_PROPOSALS'].includes(request.status)
        && !request.expiredNow && (
        <TouchableOpacity style={[styles.proposalButton, { backgroundColor: theme.accent }]} onPress={() => setShowProposalForm(true)}>
          <Ionicons name="paper-plane" size={18} color={theme.accentText} />
          <Text style={[styles.proposalButtonText, { color: theme.accentText }]}>{request.series && request.isInvited ? 'Proponer otro precio' : 'Enviar propuesta'}</Text>
        </TouchableOpacity>
      )}

      {/* Formulario de propuesta */}
      {showProposalForm && (
        <View style={[styles.formSection, glass.card, { borderColor: theme.accent }]}>
          <Text style={[styles.formTitle, { color: theme.text }]}>Tu propuesta</Text>
          {routeId && (
            <View style={[styles.viaRouteTag, { alignSelf: 'flex-start', marginBottom: spacing[3] }]}>
              <Ionicons name="navigate" size={12} color="#fff" />
              <Text style={styles.recommendedText}>Desde tu ruta: este pedido queda en tu camino</Text>
            </View>
          )}

          <Text style={[styles.label, { color: theme.textMuted }]}>Precio (COP) *</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, color: theme.inputText, borderColor: theme.border }]}
            value={price}
            onChangeText={setPrice}
            placeholder="Ej: 12000"
            placeholderTextColor={theme.inputPlaceholder}
            keyboardType="numeric"
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>Descripcion de tu propuesta *</Text>
          <TextInput
            style={[styles.input, styles.textArea, { backgroundColor: theme.inputBg, color: theme.inputText, borderColor: theme.border }]}
            value={description}
            onChangeText={setDescription}
            placeholder="Explica por que eres la mejor opcion..."
            placeholderTextColor={theme.inputPlaceholder}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>Tiempo estimado</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, color: theme.inputText, borderColor: theme.border }]}
            value={estimatedTime}
            onChangeText={setEstimatedTime}
            placeholder="Ej: 45 minutos"
            placeholderTextColor={theme.inputPlaceholder}
          />

          <Text style={[styles.label, { color: theme.textMuted }]}>¿Cuándo puedes ir? (opcional)</Text>
          {!!request.scheduledAt && (
            <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 6 }}>
              Lo pidieron para el {formatServiceDate(request.scheduledAt)}. Si no puedes ese día, propón otro.
            </Text>
          )}
          <ServiceDatePicker value={proposedDate} onChange={setProposedDate} />

          <Text style={[styles.label, { color: theme.textMuted }]}>Fotos para esta oferta (opcional, máx. 3)</Text>
          {myPortfolio.length > 0 ? (
            <View style={styles.imagePickerRow}>
              {myPortfolio.map((item: any) => {
                const selected = selectedImageIds.includes(item.id);
                return (
                  <TouchableOpacity key={item.id} onPress={() => toggleImageSelection(item.id)} style={styles.imagePickerItem}>
                    <Image source={{ uri: item.imageUrl }} style={[styles.imagePickerThumb, selected && { borderColor: theme.accent, borderWidth: 3 }]} />
                    {selected && (
                      <View style={[styles.imagePickerCheck, { backgroundColor: theme.accent }]}>
                        <Ionicons name="checkmark" size={12} color={theme.accentText} />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <TouchableOpacity onPress={() => nav.open('/portfolio-settings')}>
              <Text style={{ color: theme.accent, fontSize: 12, marginTop: 4 }}>
                Aún no tienes fotos cargadas. Toca aquí para agregar algunas.
              </Text>
            </TouchableOpacity>
          )}

          <View style={styles.formActions}>
            <TouchableOpacity style={[styles.cancelButton, { borderColor: theme.border }]} onPress={() => setShowProposalForm(false)}>
              <Text style={[styles.cancelButtonText, { color: theme.textMuted }]}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.submitButton, { backgroundColor: theme.accent }]} onPress={submitProposal} disabled={submitting}>
              <Text style={[styles.submitButtonText, { color: theme.accentText }]}>{submitting ? 'Enviando...' : 'Enviar'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>

    {/* Vista ampliada de una imagen de oferta */}
    <Modal visible={!!previewImage} transparent animationType="fade" onRequestClose={() => setPreviewImage(null)}>
      <TouchableOpacity style={styles.previewOverlay} activeOpacity={1} onPress={() => setPreviewImage(null)}>
        {previewImage && <Image source={{ uri: previewImage }} style={styles.previewImg} resizeMode="contain" />}
      </TouchableOpacity>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingTop: headerTop(50) },
  loadingText: { textAlign: 'center', marginTop: 100 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 20 },
  backText: { fontSize: 15, fontWeight: '600' },
  card: { borderRadius: 16, padding: 20, marginBottom: 20 },
  categoryRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  categoryBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  categoryText: { fontSize: 12, fontWeight: '600' },
  urgentBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#dc2626', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  urgentText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  title: { fontSize: 20, fontWeight: '800', marginBottom: 10 },
  description: { fontSize: 15, lineHeight: 22, marginBottom: 16 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  infoText: { fontSize: 14 },
  budgetText: { fontSize: 16, fontWeight: '700' },
  requesterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1 },
  avatarSmall: { width: 28, height: 28, borderRadius: 14, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  avatarSmallImg: { width: 28, height: 28, borderRadius: 14 },
  requesterName: { fontSize: 14, fontWeight: '500' },
  rating: { color: '#f39c12', fontSize: 13 },
  // Proposals
  section: { marginBottom: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  proposalCard: { borderRadius: 12, padding: 14, marginBottom: 10 },
  proposalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  providerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  providerAvatar: { width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  providerAvatarImg: { width: 30, height: 30, borderRadius: 15 },
  providerName: { fontSize: 14, fontWeight: '600' },
  proposalPrice: { fontSize: 16, fontWeight: '800' },
  proposalDesc: { fontSize: 13, marginBottom: 4 },
  proposalTime: { fontSize: 12 },
  providerRating: { color: '#f39c12', fontSize: 12, marginTop: 4 },
  recommendedTag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: '#16a34a', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginTop: 8 },
  recommendedText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  viaRouteTag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: '#2563eb', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginTop: 8 },
  viewProfileBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  viewProfileBtnText: { fontSize: 12, fontWeight: '700' },
  offerImagesRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  offerImage: { width: 64, height: 64, borderRadius: 8 },
  previewOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' },
  previewImg: { width: '100%', height: '80%' },
  imagePickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  imagePickerItem: { position: 'relative' },
  imagePickerThumb: { width: 64, height: 64, borderRadius: 8, borderWidth: 1, borderColor: 'transparent' },
  imagePickerCheck: { position: 'absolute', top: -4, right: -4, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  // CTA
  proposalButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, padding: 16, marginBottom: 20 },
  proposalButtonText: { fontSize: 16, fontWeight: '800' },
  contractButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, padding: 16, marginBottom: 20 },
  contractButtonText: { fontSize: 15, fontWeight: '800' },
  expiryBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, marginBottom: 16 },
  directBtn: { width: '100%', minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  expiryText: { flex: 1, fontSize: 13, lineHeight: 18 },
  // Form
  formSection: { borderRadius: 16, padding: 18, marginBottom: 20, borderWidth: 1 },
  formTitle: { fontSize: 17, fontWeight: '800', marginBottom: 14 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 10 },
  input: { borderRadius: 10, padding: 12, fontSize: 15, borderWidth: 1 },
  textArea: { height: 80 },
  formActions: { flexDirection: 'row', gap: 12, marginTop: 16 },
  cancelButton: { flex: 1, padding: 14, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  cancelButtonText: { fontSize: 14, fontWeight: '600' },
  submitButton: { flex: 2, padding: 14, borderRadius: 10, alignItems: 'center' },
  submitButtonText: { fontSize: 14, fontWeight: '800' },
  // Accept/Reject
  proposalActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  rejectBtn: { flex: 1, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#dc2626', alignItems: 'center' },
  rejectBtnText: { color: '#dc2626', fontSize: 13, fontWeight: '700' },
  acceptBtn: { flex: 2, padding: 10, borderRadius: 8, alignItems: 'center' },
  acceptBtnText: { fontSize: 13, fontWeight: '800' },
  acceptedBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  acceptedText: { fontSize: 12, fontWeight: '700' },
  rejectedBadge: { marginTop: 8 },
  rejectedText: { color: '#dc2626', fontSize: 12, fontWeight: '600' },
});
