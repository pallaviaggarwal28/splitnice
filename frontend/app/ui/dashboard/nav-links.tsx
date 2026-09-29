'use client';
import {
  ChartPieIcon,
  HomeIcon,
  DocumentDuplicateIcon,
  PlusIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';

const links = [
  { name: 'Home', href: '/dashboard', icon: HomeIcon, exact: true },
  { name: 'Expenses', href: '/dashboard/expenses', icon: DocumentDuplicateIcon, exact: true },
  { name: 'Groups', href: '/dashboard/groups', icon: UserGroupIcon, exact: false },
  { name: 'Insights', href: '/dashboard/insights', icon: ChartPieIcon, exact: false },
  {
    name: 'Create Expense',
    href: '/dashboard/expenses/create',
    icon: PlusIcon, 
    exact: false
  },
];

export default function NavLinks() {
  const pathname = usePathname();
  return (
    <>
      {links.map((link) => {
        const LinkIcon = link.icon;
        const isActive = link.exact
          ? pathname === link.href
          : pathname.startsWith(link.href);
        return (
          <Link
            key={link.name}
            href={link.href}
            aria-current={isActive ? 'page' : undefined}
            className={clsx(
              'flex h-[48px] grow items-center justify-center gap-2 rounded-md bg-gray-50 p-3 text-sm font-medium hover:bg-sky-100 hover:text-blue-600 md:flex-none md:justify-start md:p-2 md:px-3',
              {
                'bg-sky-100 text-blue-600': isActive,
              },
            )}
          >
            <LinkIcon className="w-6" />
            <p className="hidden md:block">{link.name}</p>
          </Link>
        );
      })}
    </>
  );
}
