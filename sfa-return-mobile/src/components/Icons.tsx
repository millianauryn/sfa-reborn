// Icons using react-native-svg (proper React Native SVG components)
import React from 'react';
import Svg, { Path, Circle, Rect, Line, Polygon, Polyline, G, Defs, Stop, LinearGradient, Pattern } from 'react-native-svg';

type IconProps = { size?: number; color?: string; filled?: boolean };

const sw = 2;
const cap = 'round' as const;
const join = 'round' as const;

// Dashboard Icon
export const DashboardIcon: React.FC<IconProps> = ({ size = 24, color = '#111827', filled = false }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={3} y={3} width={7} height={9} rx={1} stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Rect x={14} y={3} width={7} height={5} rx={1} stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Rect x={14} y={12} width={7} height={9} rx={1} stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Rect x={3} y={16} width={7} height={5} rx={1} stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
  </Svg>
);

// Map Icon
export const MapIcon: React.FC<IconProps> = ({ size = 24, color = '#111827', filled = false }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Line x1={9} x2={9} y1={3} y2={18} stroke={color} strokeWidth={sw} strokeLinecap={cap} />
    <Line x1={15} x2={15} y1={6} y2={21} stroke={color} strokeWidth={sw} strokeLinecap={cap} />
  </Svg>
);

// Orders Icon
export const OrdersIcon: React.FC<IconProps> = ({ size = 24, color = '#111827', filled = false }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Path d="M8 7h8" stroke={color} strokeWidth={sw} strokeLinecap={cap} />
    <Path d="M8 11h8" stroke={color} strokeWidth={sw} strokeLinecap={cap} />
    <Path d="M8 15h5" stroke={color} strokeWidth={sw} strokeLinecap={cap} />
  </Svg>
);

// Sync Icon
export const SyncIcon: React.FC<IconProps> = ({ size = 24, color = '#111827', filled = false }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Path d="M3 3v5h5" stroke={color} strokeWidth={sw} strokeLinecap={cap} strokeLinejoin={join} />
    <Path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Path d="M16 16h5v5" stroke={color} strokeWidth={sw} strokeLinecap={cap} strokeLinejoin={join} />
  </Svg>
);

// User/Profile Icon
export const UserIcon: React.FC<IconProps> = ({ size = 24, color = '#111827', filled = false }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} strokeLinecap={cap} strokeLinejoin={join} />
    <Circle cx={9} cy={7} r={4} stroke={color} strokeWidth={sw} fill={filled ? color : 'none'} />
  </Svg>
);

// Forward Arrow
export const ForwardIcon: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="m9 18 6-6-6-6" stroke={color} strokeWidth={2.2} strokeLinecap={cap} strokeLinejoin={join} />
  </Svg>
);

// Back Arrow
export const BackIcon: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="m15 18-6-6 6-6" stroke={color} strokeWidth={sw} strokeLinecap={cap} strokeLinejoin={join} />
  </Svg>
);

// Play Icon
export const PlayIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polygon points="6 4 20 12 6 20 6 4" fill={color} />
  </Svg>
);

// Chevron Right Double (slide to confirm)
export const ChevronRightIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="m6 17 5-5-5-5" stroke={color} strokeWidth={2.2} strokeLinecap={cap} strokeLinejoin={join} />
    <Path d="m13 17 5-5-5-5" stroke={color} strokeWidth={2.2} strokeLinecap={cap} strokeLinejoin={join} />
  </Svg>
);

// Check Icon
export const CheckIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline points="20 6 9 17 4 12" stroke={color} strokeWidth={3} strokeLinecap={cap} strokeLinejoin={join} />
  </Svg>
);

// Eye Off (password hidden)
export const EyeOffIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#475569' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" stroke={color} strokeWidth={sw} strokeLinecap={cap} strokeLinejoin={join} />
    <Path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" stroke={color} strokeWidth={sw} strokeLinecap={cap} strokeLinejoin={join} />
    <Path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" stroke={color} strokeWidth={sw} strokeLinecap={cap} strokeLinejoin={join} />
    <Line x1={2} x2={22} y1={2} y2={22} stroke={color} strokeWidth={sw} strokeLinecap={cap} />
  </Svg>
);

// Eye On (password visible)
export const EyeOnIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#475569' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" stroke={color} strokeWidth={sw} strokeLinecap={cap} strokeLinejoin={join} />
    <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={sw} />
  </Svg>
);

// Logo (hexagon with inner lines)
export const LogoIcon: React.FC<{ size?: number; color?: string }> = ({ size = 48, color = '#FFFFFF' }) => (
  <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
    <Path d="M18 4L30 11V25L18 32L6 25V11L18 4Z" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    <Path d="M6 11L18 18L30 11" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
    <Path d="M18 18V32" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    <Path d="M13 13.5L18 10.5L23 13.5" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Calendar Icon
export const CalendarIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect width={18} height={18} x={3} y={4} rx={2} stroke={color} strokeWidth={sw} />
    <Line x1={16} x2={16} y1={2} y2={6} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={8} x2={8} y1={2} y2={6} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={3} x2={21} y1={10} y2={10} stroke={color} strokeWidth={sw} />
  </Svg>
);

// Clock Icon
export const ClockIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Polyline points="12 6 12 12 16 14" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Map Pin Icon
export const MapPinIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#DC2626' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Circle cx={12} cy={10} r={3} stroke={color} strokeWidth={sw} />
  </Svg>
);

// Package/Box Icon
export const PackageIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="m3.3 7 8.7 5 8.7-5" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M12 22V12" stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Dollar Icon
export const DollarIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={12} x2={12} y1={2} y2={22} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Target Icon
export const TargetIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Circle cx={12} cy={12} r={6} stroke={color} strokeWidth={sw} />
    <Circle cx={12} cy={12} r={2} stroke={color} strokeWidth={sw} />
  </Svg>
);

// Activity Icon (heartbeat)
export const ActivityIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#DC2626' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M22 12h-4l-3 9L9 3l-3 9H2" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Plus Icon
export const PlusIcon: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={12} x2={12} y1={5} y2={19} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={5} x2={19} y1={12} y2={12} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Close/X Icon
export const CloseIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={18} x2={6} y1={6} y2={18} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={6} x2={18} y1={6} y2={18} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Search Icon
export const SearchIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#475569' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={11} cy={11} r={8} stroke={color} strokeWidth={sw} />
    <Path d="m21 21-4.35-4.35" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Bell Icon
export const BellIcon: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M13.73 21a2 2 0 0 1-3.46 0" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Home Icon
export const HomeIcon: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Polyline points="9 22 9 12 15 12 15 22" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Lock Icon
export const LockIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect width={18} height={11} x={3} y={11} rx={2} stroke={color} strokeWidth={sw} />
    <Path d="M7 11V7a5 5 0 0 1 10 0v4" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Unlock Icon
export const UnlockIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect width={18} height={11} x={3} y={11} rx={2} stroke={color} strokeWidth={sw} />
    <Path d="M7 11V7a5 5 0 0 1 9.9-1" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Shield Icon
export const ShieldIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Alert Icon
export const AlertIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#D97706' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L21.71 3.86a2 2 0 0 0-3.42 0z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Line x1={12} x2={12} y1={9} y2={13} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={12} x2={12.01} y1={17} y2={17} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Info Icon
export const InfoIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Line x1={12} x2={12} y1={16} y2={12} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={12} x2={12.01} y1={8} y2={8} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Trash Icon
export const TrashIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#DC2626' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline points="3 6 5 6 21 6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Edit Icon
export const EditIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// GPS Icon
export const GpsIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={sw} fill={color} />
  </Svg>
);

// Bar Chart Icon
export const BarChartIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={18} x2={18} y1={20} y2={10} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={12} x2={12} y1={20} y2={4} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={6} x2={6} y1={20} y2={14} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Share Icon
export const ShareIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={18} cy={5} r={3} stroke={color} strokeWidth={sw} />
    <Circle cx={6} cy={12} r={3} stroke={color} strokeWidth={sw} />
    <Circle cx={18} cy={19} r={3} stroke={color} strokeWidth={sw} />
    <Line x1={8.59} x2={15.42} y1={13.51} y2={17.49} stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Line x1={15.41} x2={8.59} y1={6.51} y2={10.49} stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Download Icon
export const DownloadIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Polyline points="7 10 12 15 17 10" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Line x1={12} x2={12} y1={15} y2={3} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Upload Icon
export const UploadIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Polyline points="17 8 12 3 7 8" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Line x1={12} x2={12} y1={3} y2={15} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Users Icon
export const UsersIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Circle cx={9} cy={7} r={4} stroke={color} strokeWidth={sw} />
    <Path d="M23 21v-2a4 4 0 0 0-3-3.87" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M16 3.13a4 4 0 0 1 0 7.75" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Settings Icon
export const SettingsIcon: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={sw} />
    <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// File Icon
export const FileIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Polyline points="14 2 14 8 20 8" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Line x1={16} x2={16} y1={13} y2={17} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={8} x2={8} y1={13} y2={17} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={12} x2={12} y1={13} y2={17} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Building/Outlet Icon
export const BuildingIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M3 21h18" stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Path d="M5 21V7l8-4v18" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M19 21V11l-6-4" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M9 9v.01" stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Path d="M9 12v.01" stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Path d="M9 15v.01" stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Path d="M9 18v.01" stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Return/Undo Icon
export const ReturnIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#DC2626' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M9 14 4 9l5-5" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Menu Icon
export const MenuIcon: React.FC<{ size?: number; color?: string }> = ({ size = 24, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={3} x2={21} y1={12} y2={12} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={3} x2={21} y1={6} y2={6} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={3} x2={21} y1={18} y2={18} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Filter Icon
export const FilterIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" stroke={color} strokeWidth={sw} />
  </Svg>
);

// Success Circle Icon
export const SuccessIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Polyline points="16 6 9 17 4 12" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Error Circle Icon
export const ErrorIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#DC2626' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Line x1={15} x2={9} y1={9} y2={15} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={9} x2={15} y1={9} y2={15} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Warning Circle Icon
export const WarningIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#D97706' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Line x1={12} x2={12} y1={8} y2={12} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Line x1={12} x2={12.01} y1={16} y2={16} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Help Circle Icon
export const HelpIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} />
    <Path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Line x1={12} x2={12.01} y1={17} y2={17} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Chevron Down Icon
export const ChevronDownIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline points="6 9 12 15 18 9" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Chevron Up Icon
export const ChevronUpIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline points="18 15 12 9 6 15" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Chevron Single Right
export const ChevronSingleRightIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="m9 18 6-6-6-6" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

// Minus Icon
export const MinusIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#111827' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={5} x2={19} y1={12} y2={12} stroke={color} strokeWidth={sw} strokeLinecap="round" />
  </Svg>
);

// Percent Icon
export const PercentIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#1E40AF' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1={19} x2={5} y1={5} y2={19} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Circle cx={6.5} cy={6.5} r={2.5} stroke={color} strokeWidth={sw} />
    <Circle cx={17.5} cy={17.5} r={2.5} stroke={color} strokeWidth={sw} />
  </Svg>
);

// Wifi Icon
export const WifiIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 20a10 10 0 0 0 10-10" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M12 20a6 6 0 0 1 6-6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M12 20a2 2 0 0 1 2-2" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Circle cx={12} cy={20} r={2} stroke={color} strokeWidth={sw} fill={color} />
  </Svg>
);

// Signal/Cellular Icon
export const SignalIcon: React.FC<{ size?: number; color?: string; bars?: number }> = ({ size = 20, color = '#16A34A', bars = 4 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    {[1, 2, 3, 4].map((i) => (
      <Line key={i} x1={3 + i * 4} x2={3 + i * 4} y1={20 - i * 4} y2={17} stroke={i <= bars ? color : '#94A3B8'} strokeWidth={sw} strokeLinecap="round" />
    ))}
  </Svg>
);

// Battery Icon
export const BatteryIcon: React.FC<{ size?: number; color?: string; level?: number }> = ({ size = 20, color = '#16A34A', level = 100 }) => {
  const fillColor = level > 50 ? '#16A34A' : level > 20 ? '#D97706' : '#DC2626';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={1} y={6} width={18} height={12} rx={2} stroke={color} strokeWidth={sw} />
      <Rect x={19} y={10} width={2} height={4} rx={1} stroke={color} strokeWidth={sw} fill={color} />
      <Rect x={3} y={8} width={Math.max(0, (14 * level) / 100)} height={8} rx={1} fill={fillColor} />
    </Svg>
  );
};

// Promo/Tag Icon
export const PromoIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#84CC16' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M7 7h.01" stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Path d="M15 9l-6 6" stroke={color} strokeWidth={sw} strokeLinecap="round" />
    <Circle cx={10.5} cy={10.5} r={0.5} fill={color} />
    <Circle cx={14.5} cy={14.5} r={0.5} fill={color} />
  </Svg>
);

// Note: MapWatermark is a larger decorative component, exported from its own file
export const MapWatermark: React.FC<{ width?: number; height?: number }> = ({ width = 390, height = 192 }) => (
  <Svg width={width} height={height} viewBox="0 0 390 192" fill="none">
    <G stroke="#CBD5E1" strokeLinecap="square">
      <Path d="M-10 48H400" strokeWidth={11} />
      <Path d="M-10 116H400" strokeWidth={9} />
      <Path d="M96 -10V200" strokeWidth={10} />
      <Path d="M244 -10V200" strokeWidth={11} />
    </G>
    <G stroke="#FFFFFF" strokeLinecap="square">
      <Path d="M-10 48H400" strokeWidth={8} />
      <Path d="M-10 116H400" strokeWidth={6} />
      <Path d="M96 -10V200" strokeWidth={7} />
      <Path d="M244 -10V200" strokeWidth={8} />
    </G>
    <G fill="#E2E8F0" stroke="#CBD5E1" strokeWidth={1}>
      <Rect x={20} y={12} width={58} height={24} rx={3} />
      <Rect x={114} y={10} width={112} height={26} rx={3} />
      <Rect x={262} y={12} width={106} height={24} rx={3} />
      <Rect x={22} y={62} width={56} height={40} rx={3} />
      <Rect x={114} y={62} width={112} height={40} rx={3} />
      <Rect x={262} y={62} width={106} height={40} rx={3} />
    </G>
  </Svg>
);

// City Grid Watermark for Login
export const CityGridWatermark: React.FC<{ width?: number; height?: number }> = ({ width = 390, height = 256 }) => (
  <Svg width={width} height={height} viewBox="0 0 390 256" fill="none">
    <Defs>
      <Pattern id="ortho-city-grid" width={64} height={64} patternUnits="userSpaceOnUse">
        <Path d="M64 0H0V64" stroke="#111827" strokeWidth={0.9} />
        <Path d="M32 0V64M0 32H64" stroke="#111827" strokeWidth={0.45} strokeDasharray="2 3" />
      </Pattern>
    </Defs>
    <Rect width={390} height={256} fill="url(#ortho-city-grid)" opacity={0.06} />
    <G fill="#111827" fillOpacity={0.08} stroke="#111827" strokeWidth={1}>
      <Rect x={24} y={28} width={44} height={36} rx={3} />
      <Rect x={86} y={24} width={56} height={44} rx={3} />
      <Rect x={172} y={20} width={48} height={38} rx={3} />
      <Rect x={256} y={26} width={54} height={42} rx={3} />
      <Rect x={328} y={30} width={40} height={36} rx={3} />
      <Rect x={30} y={90} width={52} height={38} rx={3} />
      <Rect x={112} y={88} width={46} height={42} rx={3} />
      <Rect x={234} y={88} width={56} height={38} rx={3} />
      <Rect x={316} y={92} width={48} height={40} rx={3} />
    </G>
  </Svg>
);

// Auth Icon (shield with check) for attendance
export const AuthCheckIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = '#16A34A' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
    <Polyline points="9 12 11 14 15 10" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);