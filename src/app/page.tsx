import Link from 'next/link';

export default function Home() {
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-semibold">Welcome to I-Bot</h2>
      <p className="text-gray-700">
        I-Bot helps teams structure projects, track required resources, and route item requests to holders via email.
      </p>
      <div className="grid md:grid-cols-3 gap-4">
        <Link href="/orgs" className="border rounded p-4 hover:bg-gray-50">
          <h3 className="font-medium">Organizations</h3>
          <p className="text-sm text-gray-600">Create and manage organizations and roles.</p>
        </Link>
        <Link href="/orgs/demo/projects" className="border rounded p-4 hover:bg-gray-50">
          <h3 className="font-medium">Projects</h3>
          <p className="text-sm text-gray-600">List project requirements and track statuses.</p>
        </Link>
        <Link href="/orgs/demo/inventory" className="border rounded p-4 hover:bg-gray-50">
          <h3 className="font-medium">Inventory</h3>
          <p className="text-sm text-gray-600">Add, update, and allocate items.</p>
        </Link>
      </div>
    </div>
  );
}
