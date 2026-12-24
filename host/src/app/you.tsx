// You (Play Partner's NewYou board, approved 23 Dec 2026; plan NB28 PLAY7), from the circle at the top of Today: your
// initial, name and masked phone, the venues you're on with your role at each (tap one to look as it), and Sign out,
// which goes back to Sign in. A paused venue says so; an owner's archived venue stays, last, with Restore (plan NB28
// PLAY12, Q4), which looks as it and opens its Status sheet: that reads GET /hosts/:id, so one Orbit suspended (which
// /me reads as archived) says so there with no moves, and Restore is one tap there.
import { Wide } from '@orbit/mobile/parts';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { signOut, useSession } from '../session';
import { blank } from '../station/live';
import { seatWord } from '../station/seats';
import { useStation } from '../station/state';
import { close, Pill, Sheet } from '../station/ui';

const ROLE = { admin: ['Admin', 'Everything, money too'], desk: ['Desk', 'Walk-ins, blocks and no-shows'] } as const;

export default function You() {
  const { seats, seat, setSeat } = useStation();
  const me = useSession()?.me;
  const name = me?.name?.trim() || 'You';
  // The Status sheet for that venue, by id, so it's the one tapped whatever the switch has rendered yet.
  const restore = (hostId: string) => {
    setSeat(hostId);
    router.replace({ pathname: '/setup', params: { what: 'status', host: hostId } });
  };
  return (
    <Sheet title="You">
      <View style={s.me}>
        <View style={s.face}>
          <Text style={s.faceText}>{name[0]!.toUpperCase()}</Text>
        </View>
        <View style={s.grow}>
          <Text style={s.name}>{name}</Text>
          {/* "+91 ••••• •4410", as Sign in's code line hides it */}
          {me?.phone && <Text style={s.phone}>+91 ••••• •{me.phone.slice(-4)}</Text>}
        </View>
      </View>
      <View>
        <Text style={s.h3} accessibilityRole="header">
          Your venues
        </Text>
        {seats.map((x) => {
          const v = blank(x);
          const [role, can] = ROLE[x.role];
          const word = seatWord(x.status);
          const archived = x.status === 'archived';
          return (
            <View key={x.hostId}>
              {/* Restore beside the row, not in it, so a screen reader reaches both */}
              <View style={s.line}>
                <Pressable
                  onPress={() => (setSeat(x.hostId), close())}
                  accessibilityRole="button"
                  accessibilityState={{ selected: seat?.hostId === x.hostId }}
                  accessibilityLabel={[x.name, archived ? null : role, word].filter(Boolean).join(', ')}
                  style={({ pressed }) => [s.row, pressed && s.pressed]}
                >
                  <View style={[s.mark, { backgroundColor: v.bg }]}>
                    <Text style={[s.markText, { color: v.fg }]}>{v.initials}</Text>
                  </View>
                  <View style={s.grow}>
                    <Text style={s.venue}>{x.name}</Text>
                    <Text style={s.can}>{word ?? can}</Text>
                  </View>
                  {!archived && <Text style={s.role}>{role}</Text>}
                </Pressable>
                {archived && <Pill label="Restore" spoken={`Restore ${x.name}`} onPress={() => restore(x.hostId)} />}
              </View>
            </View>
          );
        })}
      </View>
      <Wide label="Sign out" onPress={signOut} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  face: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.fill, alignItems: 'center', justifyContent: 'center' },
  faceText: { fontFamily: font.headline, fontSize: 22, color: color.text },
  name: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  phone: { ...figures, fontSize: 14, lineHeight: 20, color: color.secondary },
  h3: { marginTop: 8, marginBottom: 8, fontFamily: font.headline, fontSize: 18, lineHeight: 22, color: color.text },
  line: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderTopWidth: 1, marginTop: -1, borderColor: stoneAt(0.12) },
  row: { flex: 1, minWidth: 0, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  mark: { width: 32, height: 32, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  markText: { fontFamily: font.headline, fontSize: 13 },
  venue: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  can: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  role: { fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.text },
});
