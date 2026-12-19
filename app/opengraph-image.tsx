import { ImageResponse } from 'next/og';

export const alt =
  'Silica Messenger — Private High-Security Web Messenger by CrosX Dev Studio';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background:
            'radial-gradient(circle at 82% 20%, rgba(165, 148, 249, 0.34) 0%, rgba(11, 11, 19, 0) 48%), radial-gradient(circle at 18% 85%, rgba(56, 189, 248, 0.18) 0%, rgba(11, 11, 19, 0) 42%), linear-gradient(135deg, #0B0B13 0%, #141322 55%, #0B0B13 100%)',
          color: '#F3F2F7',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '16px',
                background: 'linear-gradient(135deg, #A594F9 0%, #6366F1 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '28px',
                fontWeight: 800,
                color: '#0B0B13',
              }}
            >
              S
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span
                style={{
                  fontSize: '26px',
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  color: '#FFFFFF',
                }}
              >
                Silica
              </span>
              <span
                style={{
                  fontSize: '15px',
                  color: '#B6B1D4',
                  letterSpacing: '0.02em',
                }}
              >
                by CrosX Dev Studio
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 20px',
              borderRadius: '999px',
              border: '1px solid rgba(165, 148, 249, 0.4)',
              background: 'rgba(165, 148, 249, 0.12)',
              fontSize: '16px',
              fontWeight: 600,
              color: '#E0D9FF',
            }}
          >
            End-to-End Protected
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: '64px',
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
              maxWidth: '980px',
              color: '#FFFFFF',
            }}
          >
            Private Messaging Built for High Security
          </div>
          <div
            style={{
              fontSize: '26px',
              lineHeight: 1.4,
              color: '#C7C3DE',
              maxWidth: '900px',
            }}
          >
            Protected 1:1 & group chats, 1080p60 video calls, 60fps screen share, 24h stories, and biometric passkey vault lock.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            flexWrap: 'wrap',
          }}
        >
          {[
            '1080p60 Video Calls',
            '60fps Screen Share',
            'View-Once Media',
            'Passkey Vault Lock',
          ].map((label) => (
            <div
              key={label}
              style={{
                display: 'flex',
                padding: '10px 18px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                fontSize: '18px',
                fontWeight: 600,
                color: '#E9E6FA',
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
