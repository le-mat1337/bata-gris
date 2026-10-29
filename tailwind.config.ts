import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

// all in fixtures is set to tailwind v3 as interims solutions

const config: Config = {
    // Tema claro único: la clase "dark" nunca se aplica, así las variantes dark: quedan inertes.
    darkMode: ["class"],
    content: [
    "./supabase/functions/_shared/voice/contracts.ts",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
  	extend: {
        // Sistema visual del rework L0 (docs/ux/rework, ADR-028). Tokens en app/globals.css.
        fontFamily: {
            sans: ['var(--font-sans)'],
        },
        fontSize: {
            title: ['1.875rem', { lineHeight: '2.25rem', letterSpacing: '-0.015em', fontWeight: '650' }],
            'title-sm': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.01em', fontWeight: '650' }],
            section: ['1.25rem', { lineHeight: '1.75rem', fontWeight: '600' }],
            block: ['1rem', { lineHeight: '1.5rem', fontWeight: '600' }],
            body: ['1rem', { lineHeight: '1.5rem' }],
            'body-sm': ['0.875rem', { lineHeight: '1.25rem' }],
            meta: ['0.75rem', { lineHeight: '1rem', fontWeight: '500' }],
        },
        maxWidth: {
            page: 'var(--container-page)',
            reading: 'var(--container-reading)',
            workspace: 'var(--container-workspace)',
        },
        boxShadow: {
            card: 'var(--shadow-card)',
            overlay: 'var(--shadow-overlay)',
            bar: 'var(--shadow-bar)',
        },
  		colors: {
            surface: { DEFAULT: 'var(--surface)', muted: 'var(--surface-muted)' },
            line: { DEFAULT: 'var(--line)', strong: 'var(--line-strong)', field: 'var(--field-border)' },
            ink: { DEFAULT: 'var(--text)', muted: 'var(--text-muted)', subtle: 'var(--text-subtle)' },
            priority: Object.fromEntries(['1', '2', '3', '4', '5', 'none'].map((n) => [n, {
                DEFAULT: `var(--priority-${n})`,
                on: `var(--priority-${n}-on)`,
                ink: `var(--priority-${n}-ink)`,
                soft: `var(--priority-${n}-soft)`,
                border: `var(--priority-${n}-border)`,
            }])),
            danger: { DEFAULT: 'var(--danger)', ink: 'var(--danger-ink)', soft: 'var(--danger-soft)', tint: 'var(--danger-tint)', border: 'var(--danger-border)' },
            ok: { DEFAULT: 'var(--success)', ink: 'var(--success-ink)', soft: 'var(--success-soft)', tint: 'var(--success-tint)', border: 'var(--success-border)' },
            caution: { DEFAULT: 'var(--warning)', ink: 'var(--warning-ink)', soft: 'var(--warning-soft)', tint: 'var(--warning-tint)', border: 'var(--warning-border)' },
            neutral: { DEFAULT: 'var(--neutral)', ink: 'var(--neutral-ink)', soft: 'var(--neutral-soft)', tint: 'var(--neutral-tint)', border: 'var(--neutral-border)' },
            brand: {
                DEFAULT: 'var(--brand)',
                hover: 'var(--brand-hover)',
                ink: 'var(--brand-ink)',
                soft: 'var(--brand-soft)',
                tint: 'var(--brand-tint)',
                border: 'var(--brand-border)',
            },
            // Portal de cuidado (rework L6): tokens --care-* de app/globals.css.
            care: {
                bg: 'var(--care-bg)', bg2: 'var(--care-bg2)', surface: 'var(--care-surface)',
                line: 'var(--care-line)', 'line-strong': 'var(--care-line-strong)',
                ink: 'var(--care-ink)', muted: 'var(--care-muted)', subtle: 'var(--care-subtle)',
                rose: { DEFAULT: 'var(--care-rose)', ink: 'var(--care-rose-ink)', soft: 'var(--care-rose-soft)' },
                purple: { DEFAULT: 'var(--care-purple)', ink: 'var(--care-purple-ink)', soft: 'var(--care-purple-soft)' },
                cobalt: { DEFAULT: 'var(--care-cobalt)', ink: 'var(--care-cobalt-ink)', soft: 'var(--care-cobalt-soft)' },
                green: { ink: 'var(--care-green-ink)', soft: 'var(--care-green-soft)' },
                teal: { ink: 'var(--care-teal-ink)', soft: 'var(--care-teal-soft)' },
                amber: { ink: 'var(--care-amber-ink)', soft: 'var(--care-amber-soft)' },
                danger: { ink: 'var(--care-danger-ink)', soft: 'var(--care-danger-soft)' },
            },
            success: 'var(--success)',
            warning: 'var(--warning)',
            patient: 'var(--patient)',
            analysis: 'var(--analysis)',
            coral: 'var(--home)',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			chart: {
  				'1': 'hsl(var(--chart-1))',
  				'2': 'hsl(var(--chart-2))',
  				'3': 'hsl(var(--chart-3))',
  				'4': 'hsl(var(--chart-4))',
  				'5': 'hsl(var(--chart-5))'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
  		},
  		borderRadius: {
            control: 'var(--radius-control)',
            card: 'var(--radius-card)',
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		},
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out'
  		}
  	}
  },
  plugins: [tailwindcssAnimate],
};
export default config;
