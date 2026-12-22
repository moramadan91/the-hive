export default function Policy() {
  return (
    <div className="page">
      <h1>Open source, free, and your own accounts</h1>
      <p>
        The Hive is a free, open source, non-commercial project under the Apache
        License 2.0. It has no paid plan, no ads, no resale of AI usage, and no
        revenue from providers. This is true for the computer app and for the
        phone app: there is nothing to buy in either.
      </p>
      <h2>How connections work</h2>
      <ul>
        <li>
          You connect your own accounts, subscriptions, or API keys. The Hive
          does not supply, share, pool, or sell access.
        </li>
        <li>
          Sign-in happens with the provider, in its own CLI or its own browser
          page. The Hive never asks for your provider password.
        </li>
        <li>
          Everything runs on your computer. The Hive servers never receive
          provider credentials.
        </li>
        <li>
          Usage counts against your own plan or bill. The Hive shows which
          connection each task will use, and asks before anything moves from a
          plan to paid usage.
        </li>
      </ul>
      <h2>Who is responsible for what</h2>
      <p>
        You are responsible for following the terms of each provider you
        connect, for the use made of your accounts, for your usage and costs,
        and for reviewing what agents do on your computer.
      </p>
      <p>
        The Hive project is responsible for the software doing what these
        documents say: not bypassing limits, not reading or copying provider
        tokens, and not offering a connection we know a provider forbids. The
        software comes without warranty, as the license says.
      </p>
      <p>
        This page explains the project. It is not legal advice, and it does not
        replace any provider&apos;s terms.
      </p>
      <h2>Being free does not lift provider rules</h2>
      <p>
        Being free or open source does not remove a provider&apos;s rules. Some
        providers document a way for open source, locally hosted apps to use a
        person&apos;s plan; others allow only their unmodified CLI, each person
        signing in with their own account, with no reselling. Some forbid
        automated use whoever makes the tool. The Hive follows each
        provider&apos;s documented route and will not use a connection a
        provider forbids.
      </p>
      <h2>No endorsement</h2>
      <p>
        Provider names belong to their owners and are used only to say what The
        Hive can work with. The Hive is not made, approved, or sponsored by any
        of them.
      </p>
      <h2>If you are a provider</h2>
      <p>
        If a connection here goes against your terms, or there is a better
        supported way, please tell the maintainers. We will correct it or remove
        the connection.
      </p>
      <h2>Copies of The Hive</h2>
      <p>
        Anyone may change and share The Hive under the license. A person who
        sells a modified version, or runs it as a hosted service, has a
        different relationship with the providers and must check the terms
        again.
      </p>
    </div>
  );
}
