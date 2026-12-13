import { Player } from './Player'

/** Development only: the player with a local sample file (client/public/dev-sample.mp4, not in Git). */
export default function PlayerPreview() {
  return (
    <div style={{ height: '100dvh' }}>
      <Player
        src="/dev-sample.mp4"
        title="שיעור לדוגמה"
        subtitle="קורס לדוגמה · פרק ראשון"
        start={4}
        onBack={() => history.back()}
        onReport={(r) => console.log('report', r)}
        next={{ title: 'השיעור הבא לדוגמה', go: () => {} }}
      />
    </div>
  )
}
