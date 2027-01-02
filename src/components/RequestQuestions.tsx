import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../services/api';
import { alertDialog } from '../services/dialog';
import { useGlass } from '../context/ThemeProvider';
import { useNotifications } from '../context/NotificationsContext';
import { PersonSafetyLink } from './PersonSafetyLink';
import { Button, spacing } from './ui';

interface Question {
  id: string;
  question: string;
  answer: string | null;
  mine: boolean;
  /** Solo la recibe el solicitante */
  askerName?: string;
  askerId?: string;
}
interface QuestionList {
  questions: Question[];
  questionsLeft: number;
  canAnswer: boolean;
}

/** Preguntas antes de ofertar: el ofertante pregunta y el solicitante responde para todos. */
export function RequestQuestions({ requestId, requesterName }: { requestId: string; requesterName?: string }) {
  const glass = useGlass();
  const theme = glass.theme;
  // Al llegar un aviso se recarga: puede ser una pregunta o respuesta de esta solicitud
  const { unread } = useNotifications();
  const [data, setData] = useState<QuestionList | null>(null);
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<QuestionList>(`/requests/${requestId}/questions`).then(setData).catch(() => {});
  }, [requestId]);
  useEffect(load, [load, unread]);

  const send = async (key: string, request: () => Promise<QuestionList>, done: () => void) => {
    setBusy(key);
    try {
      setData(await request());
      done();
    } catch (err: any) {
      alertDialog('No se pudo enviar', err?.message || 'Intenta de nuevo.');
      load();
    } finally {
      setBusy(null);
    }
  };

  const ask = () => send(
    'ask',
    () => api.post<QuestionList>(`/requests/${requestId}/questions`, { question: question.trim() }),
    () => setQuestion(''),
  );
  const answer = (id: string) => send(
    id,
    () => api.patch<QuestionList>(`/requests/${requestId}/questions/${id}`, { answer: answers[id].trim() }),
    () => setAnswers(({ [id]: _sent, ...rest }) => rest),
  );

  if (!data || (!data.questions.length && !data.questionsLeft)) return null;
  const input = [styles.input, { backgroundColor: theme.inputBg, color: theme.inputText, borderColor: theme.border }];

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: theme.text }]}>
        Preguntas{data.questions.length ? ` (${data.questions.length})` : ''}
      </Text>

      {data.questions.map((q) => (
        <View key={q.id} style={[styles.card, glass.card]}>
          {(q.mine || !!q.askerName) && (
            <Text style={[styles.meta, { color: theme.textMuted }]}>{q.mine ? 'Tu pregunta' : q.askerName}</Text>
          )}
          <Text style={[styles.question, { color: theme.text }]}>{q.question}</Text>
          {q.answer !== null ? (
            <View style={styles.answerRow}>
              <Ionicons name="return-down-forward" size={16} color={theme.accent} />
              <Text style={[styles.answer, { color: theme.text }]}>{q.answer}</Text>
            </View>
          ) : data.canAnswer ? (
            <>
              <TextInput
                style={input}
                value={answers[q.id] ?? ''}
                onChangeText={(t) => setAnswers((a) => ({ ...a, [q.id]: t }))}
                placeholder="Escribe tu respuesta"
                placeholderTextColor={theme.inputPlaceholder}
                accessibilityLabel={`Respuesta a: ${q.question}`}
                maxLength={500}
                multiline
              />
              <Button
                label="Responder a todos"
                size="sm"
                icon="send"
                loading={busy === q.id}
                disabled={!!busy || !answers[q.id]?.trim()}
                onPress={() => answer(q.id)}
              />
            </>
          ) : (
            <Text style={[styles.meta, { color: theme.textMuted }]}>Sin respuesta</Text>
          )}
          <PersonSafetyLink profileId={q.askerId} name={q.askerName} requestId={requestId} />
        </View>
      ))}

      {data.canAnswer && data.questions.some((q) => q.answer === null) && (
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Tu respuesta la verán todos los ofertantes y no se puede editar.
        </Text>
      )}

      {data.questionsLeft > 0 && (
        <View style={[styles.card, glass.card]}>
          <Text style={[styles.hint, { color: theme.textMuted }]}>
            ¿Necesitas un dato para dar tu precio? Pregúntale a {requesterName || 'quien publicó'}. Si responde, lo verán los demás ofertantes, pero no tu nombre.
          </Text>
          <TextInput
            style={input}
            value={question}
            onChangeText={setQuestion}
            placeholder="Ej: ¿hay ascensor?"
            placeholderTextColor={theme.inputPlaceholder}
            accessibilityLabel="Tu pregunta"
            maxLength={300}
            multiline
          />
          <Button
            label="Preguntar"
            variant="outline"
            size="sm"
            icon="help-circle-outline"
            loading={busy === 'ask'}
            disabled={!!busy || question.trim().length < 5}
            onPress={ask}
          />
          <Text style={[styles.meta, { color: theme.textMuted }]}>
            {data.questionsLeft === 1 ? 'Te queda 1 pregunta' : `Te quedan ${data.questionsLeft} preguntas`}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing[5], gap: spacing[2] },
  title: { fontSize: 16, fontWeight: '700' },
  card: { borderRadius: 14, padding: 14, gap: spacing[2] },
  meta: { fontSize: 12 },
  question: { fontSize: 15, fontWeight: '600', lineHeight: 21 },
  answerRow: { flexDirection: 'row', gap: 8 },
  answer: { flex: 1, fontSize: 15, lineHeight: 21 },
  hint: { fontSize: 13, lineHeight: 18 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15, minHeight: 46, textAlignVertical: 'top' },
});
